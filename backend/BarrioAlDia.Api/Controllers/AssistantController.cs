using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using BarrioAlDia.Api.Data;

namespace BarrioAlDia.Api.Controllers;

public class AssistantHistoryItem
{
    public string Role { get; set; } = "user";
    public string Content { get; set; } = string.Empty;
}

public class AssistantAskDto
{
    public string Message { get; set; } = string.Empty;
    public List<AssistantHistoryItem>? History { get; set; }
    public string? UserName { get; set; }
    public string? UserCanton { get; set; }
}

public class AssistantAction
{
    public string Label { get; set; } = string.Empty;
    public string Route { get; set; } = string.Empty;
    public string MobileTab { get; set; } = string.Empty;
    public Dictionary<string, string>? Params { get; set; }
}

public class AssistantReportDraft
{
    public string Title { get; set; } = string.Empty;
    public string Category { get; set; } = "Calles dañadas";
    public string Priority { get; set; } = "Media";
    public string Location { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
}

public class AssistantReplyResult
{
    public string Reply { get; set; } = string.Empty;
    public string Source { get; set; } = "local-db";
    public string BotName { get; set; } = "Thor";
    public List<AssistantAction> Actions { get; set; } = new();
    public AssistantReportDraft? ReportDraft { get; set; }
}

[ApiController]
[Route("api/[controller]")]
public class AssistantController : ControllerBase
{
    private readonly BarrioDbContext _context;
    private readonly IConfiguration _config;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<AssistantController> _logger;

    private static readonly string[] KnownCantons =
    {
        "cartago", "turrialba", "tarrazú", "tarrazu", "paraíso", "paraiso",
        "la unión", "la union", "el guarco", "oreamuno", "alvarado", "jiménez", "jimenez",
        "san josé", "san jose", "alajuela", "heredia", "guanacaste", "puntarenas", "limón", "limon"
    };

    public AssistantController(
        BarrioDbContext context,
        IConfiguration config,
        IHttpClientFactory httpClientFactory,
        ILogger<AssistantController> logger)
    {
        _context = context;
        _config = config;
        _httpClientFactory = httpClientFactory;
        _logger = logger;
    }

    // POST: api/assistant/ask
    [HttpPost("ask")]
    public async Task<IActionResult> Ask([FromBody] AssistantAskDto dto)
    {
        var question = (dto.Message ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(question))
        {
            return BadRequest(new { message = "Escribe una pregunta para Thor." });
        }

        var claimName = User.FindFirst("fullName")?.Value ?? User.FindFirst(ClaimTypes.Name)?.Value;
        var userName = !string.IsNullOrWhiteSpace(dto.UserName) ? dto.UserName.Trim() : claimName;
        var userCanton = !string.IsNullOrWhiteSpace(dto.UserCanton) ? dto.UserCanton.Trim() : null;

        // 1. Motor local inteligente con datos reales de SQL Server (0 tokens)
        var localResult = await TryResolveLocallyAsync(question, userName, userCanton);
        if (localResult != null)
        {
            return Ok(localResult);
        }

        // 2. Si hay clave configurada en DeepSeek:ApiKey, responder con DeepSeek + contexto en vivo
        var apiKey = _config["DeepSeek:ApiKey"];
        if (!string.IsNullOrWhiteSpace(apiKey))
        {
            var aiReply = await TryAskDeepSeekAsync(apiKey, question, dto.History, userCanton);
            if (!string.IsNullOrWhiteSpace(aiReply))
            {
                return Ok(new AssistantReplyResult
                {
                    Reply = aiReply,
                    Source = "deepseek",
                    BotName = "Thor",
                });
            }
        }

        // 3. Respaldo amigable de Thor cuando no hay clave DeepSeek
        return Ok(new AssistantReplyResult
        {
            Reply = "¡Guau! Soy Thor, tu perro guardián de Barrio al Día. Puedo ayudarte a:\n• Consultar un ticket (ej. TKT-CART-1234)\n• Ver alertas activas o noticias del cantón\n• Consultar tus reportes o reportes de un cantón (ej. \"reportes en Cartago\")\n• Pre-llenar un reporte si me cuentas qué pasó (ej. \"hay un hueco en San Nicolás\")",
            Source = "local-fallback",
            BotName = "Thor",
            Actions = new List<AssistantAction>
            {
                new() { Label = "Ver Alertas", Route = "/notifications", MobileTab = "Alertas" },
                new() { Label = "Abrir Mapa", Route = "/map", MobileTab = "Mapa" },
                new() { Label = "Reportar Incidente", Route = "/report", MobileTab = "Reportar" },
            }
        });
    }

    private async Task<AssistantReplyResult?> TryResolveLocallyAsync(string question, string? userName, string? userCanton)
    {
        var lower = question.ToLowerInvariant();

        // A) Consulta directa de Ticket (TKT-... o #12)
        var ticketMatch = Regex.Match(question, @"(TKT-[A-Z0-9-]+|#\d+)", RegexOptions.IgnoreCase);
        if (ticketMatch.Success)
        {
            var token = ticketMatch.Groups[1].Value.ToUpperInvariant();
            Models.Incident? inc = null;

            if (token.StartsWith("#") && int.TryParse(token[1..], out var idNum))
            {
                inc = await _context.Incidents.AsNoTracking().FirstOrDefaultAsync(i => i.Id == idNum);
            }
            else
            {
                inc = await _context.Incidents.AsNoTracking()
                    .FirstOrDefaultAsync(i => i.TicketCode != null && i.TicketCode.ToUpper() == token);
            }

            if (inc == null)
            {
                return new AssistantReplyResult
                {
                    Reply = $"Busqué con mi lupa el reporte {token} y no aparece registrado en la base de datos. Verifica que el código esté bien escrito.",
                    Actions = new List<AssistantAction>
                    {
                        new() { Label = "Ir a Rastrear", Route = "/track", MobileTab = "Rastrear" }
                    }
                };
            }

            var note = string.IsNullOrWhiteSpace(inc.InstitutionalNote)
                ? "Sin nota municipal todavía."
                : inc.InstitutionalNote;

            var ticketCode = inc.TicketCode ?? $"#{inc.Id}";
            return new AssistantReplyResult
            {
                Reply = $"¡Encontré el reporte {ticketCode}! 🐾\n• Título: {inc.Title}\n• Categoría: {inc.Category}\n• Estado actual: {inc.Status}\n• Ubicación: {inc.Location}\n• Nota oficial: {note}",
                Actions = new List<AssistantAction>
                {
                    new()
                    {
                        Label = $"Ver ticket {ticketCode}",
                        Route = $"/track/{ticketCode}",
                        MobileTab = "Rastrear",
                        Params = new Dictionary<string, string> { { "ticketCode", ticketCode } }
                    },
                    new() { Label = "Ver en Mapa", Route = "/map", MobileTab = "Mapa" }
                }
            };
        }

        // B) Reporte asistido por Thor (cuando describe un problema concreto para reportar)
        if (LooksLikeAssistedReportIntent(lower))
        {
            var draft = BuildReportDraft(question, lower, userCanton);
            return new AssistantReplyResult
            {
                Reply = $"¡Entendido! Ya preparé un borrador de reporte con mi lupa 🔍:\n• Categoría: {draft.Category}\n• Urgencia: {draft.Priority}\n• Ubicación: {draft.Location}\n• Descripción: {draft.Description}\n\nToca el botón de abajo para abrir el formulario ya lleno.",
                ReportDraft = draft,
                Actions = new List<AssistantAction>
                {
                    new() { Label = "Abrir reporte pre-llenado", Route = "/report", MobileTab = "Reportar" }
                }
            };
        }

        // C) Mis reportes (por usuario autenticado)
        if (lower.Contains("mis reportes") || lower.Contains("reportes tengo") || lower.Contains("mis incidentes"))
        {
            if (string.IsNullOrWhiteSpace(userName))
            {
                return new AssistantReplyResult
                {
                    Reply = "Para revisar tus reportes personales primero inicia sesión en tu cuenta. También puedes consultar cualquier ticket escribiendo su código (ej. TKT-CART-1234).",
                    Actions = new List<AssistantAction>
                    {
                        new() { Label = "Ir a Rastrear", Route = "/track", MobileTab = "Rastrear" }
                    }
                };
            }

            var nameLower = userName.ToLowerInvariant();
            var mine = await _context.Incidents.AsNoTracking()
                .Where(i => i.ReporterName != null && i.ReporterName.ToLower().Contains(nameLower))
                .OrderByDescending(i => i.Id)
                .Take(20)
                .ToListAsync();

            if (mine.Count == 0)
            {
                return new AssistantReplyResult
                {
                    Reply = $"No encontré reportes a nombre de {userName} todavía. ¡Si ves algo en tu barrio puedes reportarlo en segundos!",
                    Actions = new List<AssistantAction>
                    {
                        new() { Label = "Crear Reporte", Route = "/report", MobileTab = "Reportar" }
                    }
                };
            }

            var pend = mine.Count(i => i.Status == "Pendiente");
            var prog = mine.Count(i => i.Status == "En atención");
            var res = mine.Count(i => i.Status == "Resuelto");
            var sb = new StringBuilder($"Tienes {mine.Count} reporte(s) registrado(s) ({pend} pendiente(s), {prog} en atención, {res} resuelto(s)):\n");
            foreach (var m in mine.Take(3))
            {
                sb.AppendLine($"• {m.TicketCode ?? $"#{m.Id}"} — {m.Title} [{m.Status}]");
            }

            var latestCode = mine[0].TicketCode ?? $"#{mine[0].Id}";
            return new AssistantReplyResult
            {
                Reply = sb.ToString().Trim(),
                Actions = new List<AssistantAction>
                {
                    new()
                    {
                        Label = $"Ver {latestCode}",
                        Route = $"/track/{latestCode}",
                        MobileTab = "Rastrear",
                        Params = new Dictionary<string, string> { { "ticketCode", latestCode } }
                    },
                    new() { Label = "Ver todos", Route = "/incidents", MobileTab = "Rastrear" }
                }
            };
        }

        // D) Consultas por cantón específico
        var matchedCanton = KnownCantons.FirstOrDefault(c => lower.Contains(c));
        if (matchedCanton != null && (lower.Contains("reporte") || lower.Contains("incidente") || lower.Contains("pasa") || lower.Contains("hay") || lower.Contains("alerta")))
        {
            var cantonIncidents = await _context.Incidents.AsNoTracking()
                .Where(i => i.Location.ToLower().Contains(matchedCanton))
                .OrderByDescending(i => i.Id)
                .Take(4)
                .ToListAsync();

            var cantonAlerts = await _context.Notifications.AsNoTracking()
                .Where(n => n.Location.ToLower().Contains(matchedCanton))
                .OrderByDescending(n => n.Id)
                .Take(2)
                .ToListAsync();

            if (cantonIncidents.Count == 0 && cantonAlerts.Count == 0)
            {
                return new AssistantReplyResult
                {
                    Reply = $"No hay reportes ni alertas recientes registradas específicamente para {ToTitle(matchedCanton)}. ¡Todo tranquilo por ahí! 🐾",
                    Actions = new List<AssistantAction>
                    {
                        new() { Label = "Abrir Mapa", Route = "/map", MobileTab = "Mapa" }
                    }
                };
            }

            var sb = new StringBuilder($"Esto encontré en {ToTitle(matchedCanton)}:\n");
            foreach (var a in cantonAlerts)
            {
                sb.AppendLine($"• 🚨 [{a.RiskLevel}] {a.Title}");
            }
            foreach (var i in cantonIncidents)
            {
                sb.AppendLine($"• 📌 {i.TicketCode ?? $"#{i.Id}"} ({i.Category}) — {i.Title} [{i.Status}]");
            }

            return new AssistantReplyResult
            {
                Reply = sb.ToString().Trim(),
                Actions = new List<AssistantAction>
                {
                    new() { Label = "Ver en Mapa", Route = "/map", MobileTab = "Mapa" },
                    new() { Label = "Ver Alertas", Route = "/notifications", MobileTab = "Alertas" }
                }
            };
        }

        // E) Estadísticas generales o consulta por categoría
        if (lower.Contains("estad") || lower.Contains("resumen") || lower.Contains("cuantos") || lower.Contains("cuántos") || lower.Contains("ultimo") || lower.Contains("último"))
        {
            var total = await _context.Incidents.CountAsync();
            var pending = await _context.Incidents.CountAsync(i => i.Status == "Pendiente");
            var inProg = await _context.Incidents.CountAsync(i => i.Status == "En atención");
            var resolved = await _context.Incidents.CountAsync(i => i.Status == "Resuelto");
            var latest = await _context.Incidents.AsNoTracking().OrderByDescending(i => i.Id).FirstOrDefaultAsync();

            var latestLine = latest != null
                ? $"\nÚltimo reporte: {latest.TicketCode ?? $"#{latest.Id}"} — {latest.Title} ({latest.Location})."
                : string.Empty;

            return new AssistantReplyResult
            {
                Reply = $"Resumen en vivo del sistema 📊:\n• Total: {total} incidentes\n• Pendientes: {pending} | En atención: {inProg} | Resueltos: {resolved}{latestLine}",
                Actions = new List<AssistantAction>
                {
                    new() { Label = "Ver Mapa", Route = "/map", MobileTab = "Mapa" },
                    new() { Label = "Ver Incidentes", Route = "/incidents", MobileTab = "Rastrear" }
                }
            };
        }

        // F) Alertas activas
        if (lower.Contains("alerta") || lower.Contains("emergencia") || lower.Contains("riesgo") || lower.Contains("peligro"))
        {
            var alerts = await _context.Notifications.AsNoTracking()
                .OrderByDescending(n => n.Id)
                .Take(3)
                .ToListAsync();

            if (alerts.Count == 0)
            {
                return new AssistantReplyResult
                {
                    Reply = "¡Buenas noticias! Ahora mismo no hay alertas comunitarias activas en tu cantón. 🐾",
                    Actions = new List<AssistantAction>
                    {
                        new() { Label = "Ver Alertas", Route = "/notifications", MobileTab = "Alertas" }
                    }
                };
            }

            var sb = new StringBuilder($"Hay {alerts.Count} alerta(s) reciente(s):\n");
            foreach (var a in alerts)
            {
                sb.AppendLine($"• [{a.RiskLevel}] {a.Title} — {a.Location} ({a.Recommendation})");
            }
            return new AssistantReplyResult
            {
                Reply = sb.ToString().Trim(),
                Actions = new List<AssistantAction>
                {
                    new() { Label = "Ver Alertas en Vivo", Route = "/notifications", MobileTab = "Alertas" }
                }
            };
        }

        // G) Noticias cantonales
        if (lower.Contains("noticia") || lower.Contains("boletin") || lower.Contains("boletín") || lower.Contains("aviso"))
        {
            var news = await _context.NewsArticles.AsNoTracking()
                .OrderByDescending(n => n.Id)
                .Take(3)
                .ToListAsync();

            if (news.Count == 0)
            {
                return new AssistantReplyResult
                {
                    Reply = "Por el momento no hay comunicados publicados en el Boletín Cantonal.",
                    Actions = new List<AssistantAction>
                    {
                        new() { Label = "Ir a Noticias", Route = "/noticias", MobileTab = "Noticias" }
                    }
                };
            }

            var sb = new StringBuilder("Últimas noticias cantonales:\n");
            foreach (var n in news)
            {
                sb.AppendLine($"• ({n.Canton}) {n.Title}");
            }
            return new AssistantReplyResult
            {
                Reply = sb.ToString().Trim(),
                Actions = new List<AssistantAction>
                {
                    new() { Label = "Ver Boletín Cantonal", Route = "/noticias", MobileTab = "Noticias" }
                }
            };
        }

        // H) Cómo reportar / GPS / Mapa
        if (lower.Contains("report") || lower.Contains("como hago") || lower.Contains("cómo hago") || lower.Contains("gps") || lower.Contains("mapa"))
        {
            return new AssistantReplyResult
            {
                Reply = "Para reportar una incidencia es muy fácil:\n1. Ve a Reportar (o toca un punto en el Mapa).\n2. Presiona \"Mi ubicación\" para fijar el GPS.\n3. Elige categoría, agrega foto si quieres y envía.\nTambién puedes decirme qué está pasando (ej. \"hay un hueco en San Nicolás\") y yo te pre-lleno el reporte.",
                Actions = new List<AssistantAction>
                {
                    new() { Label = "Ir a Reportar", Route = "/report", MobileTab = "Reportar" },
                    new() { Label = "Abrir Mapa", Route = "/map", MobileTab = "Mapa" }
                }
            };
        }

        // I) Cuenta / contraseña / verificación
        if (lower.Contains("contrase") || lower.Contains("clave") || lower.Contains("verific") || lower.Contains("correo") || lower.Contains("huella") || lower.Contains("face"))
        {
            return new AssistantReplyResult
            {
                Reply = "Sobre tu cuenta:\n• Al registrarte recibes un correo con enlace/código de verificación y una contraseña temporal.\n• En el celular puedes activar Huella Digital o Face ID desde Perfil después de iniciar sesión.\n• Si olvidaste tu clave, usa \"¿Olvidó su contraseña?\" en el Login.",
                Actions = new List<AssistantAction>
                {
                    new() { Label = "Ir a Perfil", Route = "/login", MobileTab = "Perfil" }
                }
            };
        }

        // J) Saludos
        if (Regex.IsMatch(lower, @"^(hola|buenas|buenos|hey|saludos|pura vida|thor)\b"))
        {
            return new AssistantReplyResult
            {
                Reply = "¡Hola! Soy Thor 🐶🔍, tu perro guardián para ayudarte en lo que necesites. Pregúntame por alertas activas, noticias, tus reportes, reportes de un cantón o cuéntame un problema para pre-llenar tu reporte.",
                Actions = new List<AssistantAction>
                {
                    new() { Label = "Ver Alertas", Route = "/notifications", MobileTab = "Alertas" },
                    new() { Label = "Abrir Mapa", Route = "/map", MobileTab = "Mapa" }
                }
            };
        }

        return null;
    }

    private static bool LooksLikeAssistedReportIntent(string lower)
    {
        if (lower.Contains("como report") || lower.Contains("cómo report") || lower.Contains("como hago"))
            return false;

        var triggers = new[]
        {
            "quiero reportar", "necesito reportar", "reportar un", "reportar una",
            "hay un hueco", "hay una fuga", "se fue la luz", "poste sin luz",
            "inundacion", "inundación", "incendio", "accidente", "choque",
            "calle dañada", "bache", "alcantarilla", "robo", "asalto", "inseguridad"
        };

        return triggers.Any(lower.Contains);
    }

    private static AssistantReportDraft BuildReportDraft(string original, string lower, string? userCanton)
    {
        var category = "Calles dañadas";
        var priority = "Media";

        if (lower.Contains("inund") || lower.Contains("agua") || lower.Contains("alcantarilla") || lower.Contains("fuga"))
        {
            category = "Inundación";
            priority = "Alta";
        }
        else if (lower.Contains("incendio") || lower.Contains("fuego") || lower.Contains("humo"))
        {
            category = "Incendio";
            priority = "Alta";
        }
        else if (lower.Contains("accidente") || lower.Contains("choque") || lower.Contains("colisión") || lower.Contains("colision"))
        {
            category = "Accidente";
            priority = "Alta";
        }
        else if (lower.Contains("luz") || lower.Contains("poste") || lower.Contains("cable") || lower.Contains("eléctric") || lower.Contains("electric"))
        {
            category = "Poste sin luz";
            priority = "Media";
        }
        else if (lower.Contains("robo") || lower.Contains("asalto") || lower.Contains("insegur") || lower.Contains("sospechos"))
        {
            category = "Inseguridad";
            priority = "Alta";
        }

        var location = !string.IsNullOrWhiteSpace(userCanton) ? userCanton : "Cartago";
        var locMatch = Regex.Match(original, @"\b(?:en|cerca de|por)\s+([A-Za-zÁÉÍÓÚáéíóúÑñ0-9 ,.-]{3,50})", RegexOptions.IgnoreCase);
        if (locMatch.Success)
        {
            location = locMatch.Groups[1].Value.Trim().TrimEnd('.', ',');
        }

        var title = $"{category} en {location}";
        if (title.Length > 90) title = title[..90];

        return new AssistantReportDraft
        {
            Title = title,
            Category = category,
            Priority = priority,
            Location = location,
            Description = original.Trim()
        };
    }

    private static string ToTitle(string value)
    {
        if (string.IsNullOrWhiteSpace(value)) return value;
        return char.ToUpper(value[0]) + value[1..];
    }

    private async Task<string?> TryAskDeepSeekAsync(string apiKey, string question, List<AssistantHistoryItem>? history, string? userCanton)
    {
        try
        {
            var incCount = await _context.Incidents.CountAsync();
            var pendingCount = await _context.Incidents.CountAsync(i => i.Status == "Pendiente");
            var alertCount = await _context.Notifications.CountAsync();
            var newsCount = await _context.NewsArticles.CountAsync();

            var cantonInfo = string.IsNullOrWhiteSpace(userCanton) ? "" : $" Cantón del usuario: {userCanton}.";
            var systemPrompt =
                "Eres Thor, un amigable perrito guardián con chaleco morado y lupa, la mascota oficial de Barrio al Día " +
                "(plataforma vecinal de Costa Rica). " +
                "Responde siempre en español tico amable, claro y breve (máximo 4 líneas). " +
                $"Datos en vivo: {incCount} incidentes ({pendingCount} pendientes), {alertCount} alertas activas y {newsCount} noticias.{cantonInfo}";

            var messages = new List<object>
            {
                new { role = "system", content = systemPrompt }
            };

            if (history != null)
            {
                foreach (var h in history.TakeLast(6))
                {
                    if (!string.IsNullOrWhiteSpace(h.Content))
                    {
                        var role = h.Role == "assistant" ? "assistant" : "user";
                        messages.Add(new { role, content = h.Content });
                    }
                }
            }

            messages.Add(new { role = "user", content = question });

            var payload = JsonSerializer.Serialize(new
            {
                model = "deepseek-chat",
                messages,
                max_tokens = 240,
                temperature = 0.6
            });

            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(12);
            using var req = new HttpRequestMessage(HttpMethod.Post, "https://api.deepseek.com/chat/completions");
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
            req.Content = new StringContent(payload, Encoding.UTF8, "application/json");

            using var res = await client.SendAsync(req);
            if (!res.IsSuccessStatusCode)
            {
                _logger.LogWarning("DeepSeek respondió {StatusCode}", res.StatusCode);
                return null;
            }

            using var stream = await res.Content.ReadAsStreamAsync();
            using var doc = await JsonDocument.ParseAsync(stream);
            var content = doc.RootElement
                .GetProperty("choices")[0]
                .GetProperty("message")
                .GetProperty("content")
                .GetString();

            return content?.Trim();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Fallo al consultar DeepSeek; se usará respaldo local.");
            return null;
        }
    }

    // POST: api/assistant/transcribe
    [HttpPost("transcribe")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> TranscribeAudio([FromForm] IFormFile? file)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "No se recibió ningún archivo de audio." });
        }

        var groqKey = _config["Groq:ApiKey"] ?? Environment.GetEnvironmentVariable("GROQ_API_KEY");
        var openAiKey = _config["OpenAI:ApiKey"] ?? Environment.GetEnvironmentVariable("OPENAI_API_KEY");
        var geminiKey = _config["Gemini:ApiKey"] ?? Environment.GetEnvironmentVariable("GEMINI_API_KEY");

        if (string.IsNullOrWhiteSpace(groqKey) &&
            string.IsNullOrWhiteSpace(openAiKey) &&
            string.IsNullOrWhiteSpace(geminiKey))
        {
            return StatusCode(503, new
            {
                missingKey = true,
                message = "Falta configurar Groq:ApiKey, OpenAI:ApiKey o Gemini:ApiKey en appsettings.json para transcribir voz."
            });
        }

        try
        {
            using var ms = new MemoryStream();
            await file.CopyToAsync(ms);
            var bytes = ms.ToArray();
            var fileName = string.IsNullOrWhiteSpace(file.FileName) ? "audio.m4a" : file.FileName;
            var mimeType = string.IsNullOrWhiteSpace(file.ContentType) ? "audio/mp4" : file.ContentType;

            if (!string.IsNullOrWhiteSpace(groqKey))
            {
                var text = await TranscribeWithWhisperCompatibleAsync(
                    "https://api.groq.com/openai/v1/audio/transcriptions",
                    groqKey.Trim(),
                    "whisper-large-v3-turbo",
                    bytes,
                    fileName,
                    mimeType);
                if (!string.IsNullOrWhiteSpace(text)) return Ok(new { text, provider = "groq" });
            }

            if (!string.IsNullOrWhiteSpace(openAiKey))
            {
                var text = await TranscribeWithWhisperCompatibleAsync(
                    "https://api.openai.com/v1/audio/transcriptions",
                    openAiKey.Trim(),
                    "whisper-1",
                    bytes,
                    fileName,
                    mimeType);
                if (!string.IsNullOrWhiteSpace(text)) return Ok(new { text, provider = "openai" });
            }

            if (!string.IsNullOrWhiteSpace(geminiKey))
            {
                var text = await TranscribeWithGeminiAsync(geminiKey.Trim(), bytes, mimeType);
                if (!string.IsNullOrWhiteSpace(text)) return Ok(new { text, provider = "gemini" });
            }

            return StatusCode(502, new { message = "No se pudo transcribir el audio con el proveedor configurado." });
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Error transcribiendo audio para Thor.");
            return StatusCode(500, new { message = "Error interno al procesar el audio." });
        }
    }

    private async Task<string?> TranscribeWithWhisperCompatibleAsync(
        string endpoint,
        string apiKey,
        string model,
        byte[] audioBytes,
        string fileName,
        string mimeType)
    {
        var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(25);

        using var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(audioBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue(mimeType);
        form.Add(fileContent, "file", fileName);
        form.Add(new StringContent(model), "model");
        form.Add(new StringContent("es"), "language");

        using var req = new HttpRequestMessage(HttpMethod.Post, endpoint);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
        req.Content = form;

        using var res = await client.SendAsync(req);
        if (!res.IsSuccessStatusCode)
        {
            _logger.LogWarning("Whisper endpoint {Endpoint} respondió {Status}", endpoint, res.StatusCode);
            return null;
        }

        using var stream = await res.Content.ReadAsStreamAsync();
        using var doc = await JsonDocument.ParseAsync(stream);
        return doc.RootElement.TryGetProperty("text", out var textProp)
            ? textProp.GetString()?.Trim()
            : null;
    }

    private async Task<string?> TranscribeWithGeminiAsync(string apiKey, byte[] audioBytes, string mimeType)
    {
        var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(25);

        var body = JsonSerializer.Serialize(new
        {
            contents = new[]
            {
                new
                {
                    parts = new object[]
                    {
                        new { text = "Transcribe este audio en español exactamente como se escucha, sin agregar comentarios ni comillas." },
                        new
                        {
                            inline_data = new
                            {
                                mime_type = mimeType,
                                data = Convert.ToBase64String(audioBytes)
                            }
                        }
                    }
                }
            },
            generationConfig = new
            {
                temperature = 0,
                maxOutputTokens = 200
            }
        });

        var url = $"https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key={Uri.EscapeDataString(apiKey)}";
        using var req = new HttpRequestMessage(HttpMethod.Post, url);
        req.Content = new StringContent(body, Encoding.UTF8, "application/json");

        using var res = await client.SendAsync(req);
        if (!res.IsSuccessStatusCode)
        {
            _logger.LogWarning("Gemini STT respondió {Status}", res.StatusCode);
            return null;
        }

        using var stream = await res.Content.ReadAsStreamAsync();
        using var doc = await JsonDocument.ParseAsync(stream);
        if (doc.RootElement.TryGetProperty("candidates", out var candidates) && candidates.GetArrayLength() > 0)
        {
            var parts = candidates[0].GetProperty("content").GetProperty("parts");
            if (parts.GetArrayLength() > 0 && parts[0].TryGetProperty("text", out var textProp))
            {
                return textProp.GetString()?.Trim();
            }
        }
        return null;
    }
}

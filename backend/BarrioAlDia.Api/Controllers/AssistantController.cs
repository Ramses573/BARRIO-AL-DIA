using System.Net.Http.Headers;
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
}

[ApiController]
[Route("api/[controller]")]
public class AssistantController : ControllerBase
{
    private readonly BarrioDbContext _context;
    private readonly IConfiguration _config;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly ILogger<AssistantController> _logger;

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

        // 1. Motor local inteligente con datos reales de SQL Server (0 tokens)
        var localReply = await TryResolveLocallyAsync(question);
        if (localReply != null)
        {
            return Ok(new
            {
                reply = localReply,
                source = "local-db",
                botName = "Thor"
            });
        }

        // 2. Si hay clave configurada en DeepSeek:ApiKey, responder con DeepSeek + contexto en vivo
        var apiKey = _config["DeepSeek:ApiKey"];
        if (!string.IsNullOrWhiteSpace(apiKey))
        {
            var aiReply = await TryAskDeepSeekAsync(apiKey, question, dto.History);
            if (!string.IsNullOrWhiteSpace(aiReply))
            {
                return Ok(new
                {
                    reply = aiReply,
                    source = "deepseek",
                    botName = "Thor"
                });
            }
        }

        // 3. Respaldo amigable de Thor cuando no hay clave DeepSeek
        return Ok(new
        {
            reply = "¡Guau! Soy Thor, tu asistente de Barrio al Día. Puedo ayudarte a:\n• Consultar un ticket (escribe su código, ej. TKT-CART-1234)\n• Ver alertas activas (escribe \"alertas\")\n• Leer noticias del cantón (escribe \"noticias\")\n• Explicarte cómo reportar o usar el mapa GPS.",
            source = "local-fallback",
            botName = "Thor"
        });
    }

    private async Task<string?> TryResolveLocallyAsync(string question)
    {
        var lower = question.ToLowerInvariant();

        // A) Consulta directa de Ticket (TKT-... o #12)
        var ticketMatch = Regex.Match(question, @"(TKT-[A-Z]+-\d+|#\d+)", RegexOptions.IgnoreCase);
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
                    .FirstOrDefaultAsync(i => i.TicketCode.ToUpper() == token);
            }

            if (inc == null)
            {
                return $"Busqué con mi lupa el reporte {token} y no aparece registrado en la base de datos. Verifica que el código esté bien escrito.";
            }

            var note = string.IsNullOrWhiteSpace(inc.InstitutionalNote)
                ? "Sin nota municipal todavía."
                : inc.InstitutionalNote;

            return $"¡Encontré el reporte {inc.TicketCode}! 🐾\n• Título: {inc.Title}\n• Categoría: {inc.Category}\n• Estado actual: {inc.Status}\n• Ubicación: {inc.Location}\n• Nota oficial: {note}";
        }

        // B) Alertas activas
        if (lower.Contains("alerta") || lower.Contains("emergencia") || lower.Contains("riesgo") || lower.Contains("peligro"))
        {
            var alerts = await _context.Notifications.AsNoTracking()
                .OrderByDescending(n => n.Id)
                .Take(3)
                .ToListAsync();

            if (alerts.Count == 0)
            {
                return "¡Buenas noticias! Ahora mismo no hay alertas comunitarias activas en tu cantón. 🐾";
            }

            var sb = new StringBuilder($"Hay {alerts.Count} alerta(s) reciente(s):\n");
            foreach (var a in alerts)
            {
                sb.AppendLine($"• [{a.RiskLevel}] {a.Title} — {a.Location} ({a.Recommendation})");
            }
            return sb.ToString().Trim();
        }

        // C) Noticias cantonales
        if (lower.Contains("noticia") || lower.Contains("boletin") || lower.Contains("boletín") || lower.Contains("aviso"))
        {
            var news = await _context.NewsArticles.AsNoTracking()
                .OrderByDescending(n => n.Id)
                .Take(3)
                .ToListAsync();

            if (news.Count == 0)
            {
                return "Por el momento no hay comunicados publicados en el Boletín Cantonal.";
            }

            var sb = new StringBuilder("Últimas noticias cantonales:\n");
            foreach (var n in news)
            {
                sb.AppendLine($"• ({n.Canton}) {n.Title}");
            }
            return sb.ToString().Trim();
        }

        // D) Cómo reportar / GPS / Mapa
        if (lower.Contains("report") || lower.Contains("como hago") || lower.Contains("cómo hago") || lower.Contains("gps") || lower.Contains("mapa"))
        {
            return "Para reportar una incidencia es muy fácil:\n1. Ve a la pestaña Reportar (o toca un punto en el Mapa Real).\n2. Presiona \"Mi ubicación\" para fijar el GPS o marca el punto en el mapa.\n3. Elige categoría, agrega foto si quieres y envía.\nAl terminar recibirás un código TKT-... para darle seguimiento.";
        }

        // E) Cuenta / contraseña / verificación
        if (lower.Contains("contrase") || lower.Contains("clave") || lower.Contains("verific") || lower.Contains("correo"))
        {
            return "Sobre tu cuenta:\n• Al registrarte recibes un correo con enlace/código de verificación y una contraseña temporal.\n• Al iniciar sesión por primera vez el sistema te pide cambiarla.\n• Si olvidaste tu clave, usa \"¿Olvidó su contraseña?\" en el Login.";
        }

        // F) Saludos
        if (Regex.IsMatch(lower, @"^(hola|buenas|buenos|hey|saludos|pura vida|thor)\b"))
        {
            return "¡Hola, soy Thor! 🐶🔍 Estoy aquí para ayudarte en Barrio al Día. Pregúntame por alertas activas, últimas noticias, cómo reportar o dime un código de ticket (ej. TKT-CART-1234).";
        }

        return null;
    }

    private async Task<string?> TryAskDeepSeekAsync(string apiKey, string question, List<AssistantHistoryItem>? history)
    {
        try
        {
            var incCount = await _context.Incidents.CountAsync();
            var alertCount = await _context.Notifications.CountAsync();
            var newsCount = await _context.NewsArticles.CountAsync();

            var systemPrompt =
                "Eres Thor, un amigable perrito detective con chaleco morado y lupa, la mascota oficial de Barrio al Día " +
                "(plataforma vecinal de Cartago, Turrialba y Tarrazú en Costa Rica). " +
                "Responde siempre en español tico amable, claro y breve (máximo 4 líneas). " +
                $"Datos en vivo del sistema: {incCount} incidentes registrados, {alertCount} alertas activas y {newsCount} noticias publicadas.";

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
}

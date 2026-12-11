using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using BarrioAlDia.Api.Data;
using BarrioAlDia.Api.Hubs;
using BarrioAlDia.Api.Models;
using BarrioAlDia.Api.DTOs;

namespace BarrioAlDia.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class IncidentsController : ControllerBase
{
    private readonly BarrioDbContext _context;
    private readonly IHubContext<ChatHub> _hubContext;

    public IncidentsController(BarrioDbContext context, IHubContext<ChatHub> hubContext)
    {
        _context = context;
        _hubContext = hubContext;
    }

    private static string? FormatIncidentPhotoUrl(string? photo)
    {
        if (string.IsNullOrWhiteSpace(photo)) return null;
        if (photo.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
            photo.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
            photo.StartsWith("data:", StringComparison.OrdinalIgnoreCase) ||
            photo.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
        {
            return photo;
        }
        return $"/uploads/{photo}";
    }

    // GET: api/incidents
    [HttpGet]
    public async Task<IActionResult> GetIncidents(
        [FromQuery] string? search,
        [FromQuery] string? category,
        [FromQuery] string? status,
        [FromQuery] string? canton,
        [FromQuery] string? sortBy = "recientes")
    {
        var query = _context.Incidents
            .Include(i => i.Photos)
            .Include(i => i.Comments)
            .AsNoTracking()
            .AsQueryable();

        // Filtro por búsqueda
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            query = query.Where(i =>
                i.Title.ToLower().Contains(s) ||
                i.Location.ToLower().Contains(s) ||
                i.Description.ToLower().Contains(s) ||
                i.Id.ToString() == s);
        }

        // Filtro por categoría
        if (!string.IsNullOrWhiteSpace(category) && !category.Equals("Todas", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(i => i.Category.ToLower() == category.ToLower());
        }

        // Filtro por estado
        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("Todos", StringComparison.OrdinalIgnoreCase))
        {
            if (status.Contains("atención", StringComparison.OrdinalIgnoreCase) || status.Contains("proceso", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(i => i.Status == "En atención" || i.Status == "En proceso");
            }
            else
            {
                query = query.Where(i => i.Status.ToLower() == status.ToLower());
            }
        }

        // Filtro por cantón
        if (!string.IsNullOrWhiteSpace(canton) && !canton.Equals("Todos", StringComparison.OrdinalIgnoreCase))
        {
            var c = canton.ToLower();
            if (c.Contains("cartago") || c.Contains("san blas"))
            {
                query = query.Where(i => i.Location.ToLower().Contains("cartago") || i.Location.ToLower().Contains("san blas") || i.Location.ToLower().Contains("carmen"));
            }
            else if (c.Contains("turrialba"))
            {
                query = query.Where(i => i.Location.ToLower().Contains("turrialba"));
            }
            else if (c.Contains("tarrazú") || c.Contains("tarrazu"))
            {
                query = query.Where(i => i.Location.ToLower().Contains("tarrazú") || i.Location.ToLower().Contains("tarrazu") || i.Location.ToLower().Contains("marcos"));
            }
            else
            {
                query = query.Where(i => i.Location.ToLower().Contains(c));
            }
        }

        // Ordenamiento dinámico
        query = sortBy?.ToLower() switch
        {
            "antiguos" => query.OrderBy(i => i.Id),
            "votos" => query.OrderByDescending(i => i.Votes).ThenByDescending(i => i.Id),
            "prioridad" => query.OrderByDescending(i => i.Priority == "Alta" ? 3 : i.Priority == "Media" ? 2 : 1).ThenByDescending(i => i.Id),
            _ => query.OrderByDescending(i => i.Id) // "recientes" por defecto
        };

        var list = await query.ToListAsync();

        var result = list.Select(i => new
        {
            i.Id,
            i.Title,
            i.Category,
            i.Location,
            i.Lat,
            i.Lng,
            i.Date,
            i.Description,
            i.Priority,
            i.Status,
            i.IsAnonymous,
            i.ReporterName,
            ReporterUsername = i.IsAnonymous ? null : i.ReporterUsername,
            i.TicketCode,
            i.Video,
            i.GpsAccuracy,
            i.InstitutionalNote,
            i.Photo,
            i.Votes,
            i.CreatedAt,
            Image = i.Photos.FirstOrDefault()?.PhotoUrl ?? FormatIncidentPhotoUrl(i.Photo),
            Photos = i.Photos.Select(p => new { name = p.PhotoName, preview = p.PhotoUrl }),
            CommentsCount = i.Comments.Count
        });

        return Ok(result);
    }

    // GET: api/incidents/my-tickets (para selector de chat: admins ven todos, vecinos solo sus propios reportes)
    [Authorize]
    [HttpGet("my-tickets")]
    public async Task<IActionResult> GetMyTickets()
    {
        var isOfficial = string.Equals(User.FindFirstValue("userType"), "Official", StringComparison.OrdinalIgnoreCase);
        var currentUsername = (User.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? User.Identity?.Name ?? string.Empty).Trim().ToLowerInvariant();
        var currentFullName = (User.FindFirstValue("fullName") ?? string.Empty).Trim().ToLowerInvariant();

        var query = _context.Incidents.AsQueryable();
        if (!isOfficial)
        {
            query = query.Where(i =>
                (!string.IsNullOrEmpty(i.ReporterUsername) && i.ReporterUsername.ToLower() == currentUsername) ||
                (string.IsNullOrEmpty(i.ReporterUsername) && !string.IsNullOrEmpty(i.ReporterName) && !string.IsNullOrEmpty(currentFullName) && i.ReporterName.ToLower() == currentFullName));
        }

        var list = await query
            .OrderByDescending(i => i.Id)
            .Select(i => new
            {
                i.Id,
                i.TicketCode,
                i.Title,
                i.Category,
                i.Status,
                i.IsAnonymous,
                i.ReporterName,
                i.ReporterUsername
            })
            .ToListAsync();

        return Ok(list);
    }

    // GET: api/incidents/5
    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetIncidentById(int id)
    {
        var incident = await _context.Incidents
            .Include(i => i.Photos)
            .Include(i => i.Comments.OrderBy(c => c.CreatedAt))
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.Id == id);

        if (incident == null)
        {
            return NotFound(new { message = $"El incidente #{id} no existe en la base de datos municipal." });
        }

        var result = new
        {
            incident.Id,
            incident.Title,
            incident.Category,
            incident.Location,
            incident.Lat,
            incident.Lng,
            incident.Date,
            incident.Description,
            incident.Priority,
            incident.Status,
            incident.IsAnonymous,
            incident.ReporterName,
            incident.TicketCode,
            incident.Video,
            incident.GpsAccuracy,
            incident.InstitutionalNote,
            incident.Photo,
            incident.Votes,
            incident.CreatedAt,
            Image = incident.Photos.FirstOrDefault()?.PhotoUrl ?? FormatIncidentPhotoUrl(incident.Photo),
            Photos = incident.Photos.Select(p => new { name = p.PhotoName, preview = p.PhotoUrl }),
            Comments = incident.Comments.Select(c => new
            {
                c.Id,
                c.Author,
                c.Text,
                c.Photo,
                c.Date,
                c.CreatedAt
            })
        };

        return Ok(result);
    }

    // GET: api/incidents/ticket/{ticketCode}
    [Authorize]
    [HttpGet("ticket/{ticketCode}")]
    public async Task<IActionResult> GetIncidentByTicket(string ticketCode)
    {
        var cleaned = ticketCode.Trim().ToUpper();
        var incident = await _context.Incidents
            .Include(i => i.Photos)
            .Include(i => i.Comments.OrderBy(c => c.CreatedAt))
            .AsNoTracking()
            .FirstOrDefaultAsync(i => (i.TicketCode != null && i.TicketCode.ToUpper() == cleaned) || i.Id.ToString() == cleaned);

        if (incident == null)
        {
            return NotFound(new { message = $"Ticket {ticketCode} no localizado en la base de datos municipal." });
        }

        var isOfficial = string.Equals(User.FindFirstValue("userType"), "Official", StringComparison.OrdinalIgnoreCase);
        if (!isOfficial)
        {
            var currentUsername = (User.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? User.Identity?.Name ?? string.Empty).Trim();
            var currentFullName = (User.FindFirstValue("fullName") ?? string.Empty).Trim();
            var isOwner = !string.IsNullOrWhiteSpace(incident.ReporterUsername)
                ? string.Equals(incident.ReporterUsername.Trim(), currentUsername, StringComparison.OrdinalIgnoreCase)
                : (!string.IsNullOrWhiteSpace(incident.ReporterName) && !string.IsNullOrWhiteSpace(currentFullName) &&
                   string.Equals(incident.ReporterName.Trim(), currentFullName, StringComparison.OrdinalIgnoreCase));
            if (!isOwner)
            {
                return StatusCode(403, new { message = "Solo puedes consultar el seguimiento de tus propios reportes." });
            }
        }

        var result = new
        {
            incident.Id,
            incident.Title,
            incident.Category,
            incident.Location,
            incident.Lat,
            incident.Lng,
            incident.Date,
            incident.Description,
            incident.Priority,
            incident.Status,
            incident.IsAnonymous,
            incident.ReporterName,
            incident.TicketCode,
            incident.Video,
            incident.GpsAccuracy,
            incident.InstitutionalNote,
            incident.Photo,
            incident.Votes,
            incident.CreatedAt,
            Image = incident.Photos.FirstOrDefault()?.PhotoUrl ?? FormatIncidentPhotoUrl(incident.Photo),
            Photos = incident.Photos.Select(p => new { name = p.PhotoName, preview = p.PhotoUrl })
        };

        return Ok(result);
    }

    // POST: api/incidents/upload-photo
    [HttpPost("upload-photo")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(10_485_760)]
    public async Task<IActionResult> UploadIncidentPhoto([FromForm] IFormFile? file)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "Imagen no provista o vacía." });
        }

        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(ext)) ext = ".jpg";
        var contentType = (file.ContentType ?? string.Empty).ToLowerInvariant();
        var allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".heic", ".heif", ".avif", ".svg", ".tif", ".tiff"
        };
        if (!allowed.Contains(ext) && !contentType.StartsWith("image/"))
        {
            return BadRequest(new { message = $"Formato de imagen no permitido ({ext})." });
        }

        var uploadsDir = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", "uploads", "incidents");
        if (!Directory.Exists(uploadsDir))
        {
            Directory.CreateDirectory(uploadsDir);
        }

        var fileName = $"inc_{DateTime.UtcNow.Ticks}_{Guid.NewGuid().ToString("N")[..8]}{ext.ToLowerInvariant()}";
        var filePath = Path.Combine(uploadsDir, fileName);

        using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        return Ok(new { photoUrl = $"/uploads/incidents/{fileName}", fileName });
    }

    public class UploadPhotoBase64Dto
    {
        public string Base64 { get; set; } = string.Empty;
        public string? FileName { get; set; }
    }

    // POST: api/incidents/upload-photo-base64
    [HttpPost("upload-photo-base64")]
    [RequestSizeLimit(15_728_640)]
    public async Task<IActionResult> UploadIncidentPhotoBase64([FromBody] UploadPhotoBase64Dto dto)
    {
        if (string.IsNullOrWhiteSpace(dto?.Base64))
        {
            return BadRequest(new { message = "Imagen base64 no provista." });
        }

        var raw = dto.Base64.Trim();
        var commaIdx = raw.IndexOf(',');
        if (commaIdx >= 0) raw = raw[(commaIdx + 1)..];

        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(raw);
        }
        catch
        {
            return BadRequest(new { message = "Formato base64 inválido." });
        }

        var ext = Path.GetExtension(dto.FileName ?? string.Empty);
        if (string.IsNullOrWhiteSpace(ext)) ext = ".jpg";

        var uploadsDir = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", "uploads", "incidents");
        if (!Directory.Exists(uploadsDir))
        {
            Directory.CreateDirectory(uploadsDir);
        }

        var fileName = $"inc_{DateTime.UtcNow.Ticks}_{Guid.NewGuid().ToString("N")[..8]}{ext.ToLowerInvariant()}";
        var filePath = Path.Combine(uploadsDir, fileName);
        await System.IO.File.WriteAllBytesAsync(filePath, bytes);

        return Ok(new { photoUrl = $"/uploads/incidents/{fileName}", fileName });
    }

    // POST: api/incidents/upload-video
    [HttpPost("upload-video")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(26_214_400)]
    public async Task<IActionResult> UploadIncidentVideo([FromForm] IFormFile? file)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "Video no provisto o vacío." });
        }

        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrWhiteSpace(ext)) ext = ".mp4";
        var contentType = (file.ContentType ?? string.Empty).ToLowerInvariant();
        var allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".mp4", ".webm", ".mov", ".m4v", ".mkv", ".avi", ".3gp", ".wmv", ".flv", ".mpeg", ".mpg", ".ogv"
        };
        if (!allowed.Contains(ext) && !contentType.StartsWith("video/"))
        {
            return BadRequest(new { message = $"Formato de video no permitido ({ext})." });
        }

        var uploadsDir = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", "uploads", "incidents");
        if (!Directory.Exists(uploadsDir))
        {
            Directory.CreateDirectory(uploadsDir);
        }

        var fileName = $"vid_{DateTime.UtcNow.Ticks}_{Guid.NewGuid().ToString("N")[..8]}{ext.ToLowerInvariant()}";
        var filePath = Path.Combine(uploadsDir, fileName);

        using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        return Ok(new { videoUrl = $"/uploads/incidents/{fileName}", fileName });
    }

    // POST: api/incidents
    [HttpPost]
    public async Task<IActionResult> CreateIncident([FromBody] CreateIncidentDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var cleanLocation = (dto.Location ?? string.Empty).Trim();
        var cleanDescription = (dto.Description ?? string.Empty).Trim();
        if (cleanLocation.Length < 5)
        {
            return BadRequest(new { message = "La ubicación debe tener al menos 5 caracteres." });
        }
        if (cleanDescription.Length < 10)
        {
            return BadRequest(new { message = "La descripción debe tener al menos 10 caracteres." });
        }
        if ((dto.Lat != 0 && (dto.Lat < -90m || dto.Lat > 90m)) || (dto.Lng != 0 && (dto.Lng < -180m || dto.Lng > 180m)))
        {
            return BadRequest(new { message = "Las coordenadas GPS enviadas no son válidas." });
        }

        // Asignación de coordenadas por defecto en Cartago si no vinieron fijadas
        decimal lat = dto.Lat != 0 ? dto.Lat : 9.8644m + (decimal)((Random.Shared.NextDouble() - 0.5) * 0.02);
        decimal lng = dto.Lng != 0 ? dto.Lng : -83.9194m + (decimal)((Random.Shared.NextDouble() - 0.5) * 0.02);

        var incident = new Incident
        {
            Title = dto.Title,
            Category = dto.Category,
            Location = cleanLocation,
            Lat = lat,
            Lng = lng,
            Date = DateTime.Now.ToString("yyyy-MM-dd"),
            Description = cleanDescription,
            Priority = dto.Priority,
            Status = "Pendiente",
            IsAnonymous = dto.IsAnonymous,
            GpsAccuracy = dto.GpsAccuracy,
            Photo = dto.Photo,
            TicketCode = dto.TicketCode ?? $"TKT-CART-{Random.Shared.Next(1000, 9999)}",
            ReporterName = dto.IsAnonymous ? null : (dto.ReporterName ?? User?.FindFirstValue("fullName") ?? "Ramsés Solano Calvo"),
            ReporterUsername = (User?.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? User?.Identity?.Name)?.Trim(),
            Video = dto.Video,
            Votes = 0,
            CreatedAt = DateTime.UtcNow
        };

        // Adjuntar galería de fotos si se enviaron
        if (dto.Photos != null && dto.Photos.Any())
        {
            foreach (var p in dto.Photos)
            {
                incident.Photos.Add(new IncidentPhoto
                {
                    PhotoName = p.Name,
                    PhotoUrl = p.Preview,
                    CreatedAt = DateTime.UtcNow
                });
            }
        }

        _context.Incidents.Add(incident);

        var priorityNorm = (incident.Priority ?? "Media").Trim().ToLowerInvariant();
        var riskLevel = priorityNorm switch
        {
            "alta" => "RIESGO ALTO",
            "baja" => "RIESGO BAJO",
            _ => "RIESGO MEDIO"
        };
        var recommendation = riskLevel switch
        {
            "RIESGO ALTO" => "Evitar la zona y seguir indicaciones de emergencias o municipalidad.",
            "RIESGO BAJO" => "Aviso preventivo comunitario registrado para seguimiento municipal.",
            _ => "Transitar con precaución mientras la cuadrilla atiende el reporte."
        };

        var alertTitle = string.IsNullOrWhiteSpace(incident.Title)
            ? $"{incident.Category} en {incident.Location}"
            : incident.Title;
        var alertStatus = $"Ticket {incident.TicketCode}";

        var autoAlert = new Notification
        {
            Title = alertTitle.Length > 200 ? alertTitle[..200] : alertTitle,
            Category = (incident.Category ?? "Incidencia").Length > 60 ? incident.Category![..60] : (incident.Category ?? "Incidencia"),
            Location = cleanLocation.Length > 250 ? cleanLocation[..250] : cleanLocation,
            Date = incident.Date,
            Time = DateTime.Now.ToString("h:mm tt"),
            RiskLevel = riskLevel,
            Description = cleanDescription.Length > 500 ? cleanDescription[..500] : cleanDescription,
            Recommendation = recommendation,
            Status = alertStatus.Length > 40 ? alertStatus[..40] : alertStatus,
            CreatedAt = DateTime.UtcNow
        };
        _context.Notifications.Add(autoAlert);

        await _context.SaveChangesAsync();

        await _hubContext.Clients.All.SendAsync("IncidentsUpdated", new
        {
            action = "created",
            id = incident.Id,
            status = incident.Status
        });
        await _hubContext.Clients.All.SendAsync("NotificationsUpdated");

        return CreatedAtAction(nameof(GetIncidentById), new { id = incident.Id }, new
        {
            incident.Id,
            incident.Title,
            incident.Category,
            incident.Location,
            incident.Lat,
            incident.Lng,
            incident.Date,
            incident.Status,
            incident.Priority,
            incident.TicketCode,
            incident.ReporterName,
            incident.Video,
            message = "Incidente registrado exitosamente en el servidor municipal."
        });
    }

    // PATCH: api/incidents/5/status
    [Authorize(Policy = "OfficialOnly")]
    [HttpPatch("{id:int}/status")]
    public async Task<IActionResult> UpdateIncidentStatus(int id, [FromBody] UpdateIncidentStatusDto dto)
    {
        var incident = await _context.Incidents
            .Include(i => i.Photos)
            .FirstOrDefaultAsync(i => i.Id == id);
        if (incident == null)
        {
            return NotFound(new { message = $"Incidente #{id} no encontrado." });
        }

        var previousStatus = incident.Status;
        if (string.Equals(previousStatus, "Resuelto", StringComparison.OrdinalIgnoreCase) &&
            !string.Equals(dto.Status, "Resuelto", StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new { message = "Este reporte ya fue resuelto y no puede cambiar de estado." });
        }

        incident.Status = dto.Status;
        if (!string.IsNullOrWhiteSpace(dto.InstitutionalNote))
        {
            incident.InstitutionalNote = dto.InstitutionalNote;
        }

        var statusNotificationCreated = false;
        var nextNorm = (dto.Status ?? string.Empty).Trim().ToLowerInvariant();
        if (previousStatus != dto.Status && (nextNorm == "en atención" || nextNorm == "resuelto"))
        {
            statusNotificationCreated = true;
            var locLower = (incident.Location ?? string.Empty).ToLowerInvariant();
            var canton = locLower.Contains("turrialba")
                ? "Turrialba"
                : locLower.Contains("tarrazú") || locLower.Contains("tarrazu")
                    ? "Tarrazú"
                    : "Cartago";

            var newsCategory = (incident.Category ?? string.Empty).ToLowerInvariant() switch
            {
                var c when c.Contains("calle") || c.Contains("accidente") => "Vial",
                var c when c.Contains("inund") => "Agua y Alcantarillado",
                var c when c.Contains("luz") || c.Contains("poste") => "Electricidad",
                var c when c.Contains("incendio") || c.Contains("insegur") => "Alerta CNE",
                _ => "Comunitario"
            };

            var ticketCode = string.IsNullOrWhiteSpace(incident.TicketCode) ? $"#{incident.Id}" : incident.TicketCode;
            var statusLabel = nextNorm == "resuelto" ? "Resuelto" : "En atención";
            var noteDetail = string.IsNullOrWhiteSpace(incident.InstitutionalNote)
                ? "Cuadrilla municipal asignada para seguimiento en sitio."
                : incident.InstitutionalNote;

            var titleText = $"{statusLabel}: {incident.Category} en {incident.Location} ({ticketCode})";
            if (titleText.Length > 200) titleText = titleText[..200];

            var summaryText = $"Reporte {ticketCode} actualizado a \"{statusLabel}\". {noteDetail}";
            if (summaryText.Length > 500) summaryText = summaryText[..500];

            var newsImageCandidate = incident.Photos.FirstOrDefault()?.PhotoUrl ?? FormatIncidentPhotoUrl(incident.Photo);
            var safeNewsImage = (!string.IsNullOrWhiteSpace(newsImageCandidate)
                && !newsImageCandidate.StartsWith("data:", StringComparison.OrdinalIgnoreCase)
                && newsImageCandidate.Length <= 500)
                ? newsImageCandidate
                : null;

            _context.NewsArticles.Add(new NewsArticle
            {
                Title = titleText,
                Summary = summaryText,
                Content = $"Comunicado oficial ({ticketCode}): El reporte de {incident.Category} ubicado en {incident.Location} pasó a estado \"{statusLabel}\".\n\nDetalle ciudadano: {incident.Description}\n\nNota institucional: {noteDetail}",
                Category = newsCategory,
                Canton = canton,
                District = "Centro",
                AuthorEntity = $"Municipalidad de {canton}",
                PublishedAt = DateTime.UtcNow,
                IsUrgent = string.Equals(incident.Priority, "Alta", StringComparison.OrdinalIgnoreCase),
                ImageUrl = safeNewsImage,
                Lat = (double)incident.Lat,
                Lng = (double)incident.Lng
            });

            var notifTitle = nextNorm == "resuelto"
                ? $"Reporte Resuelto ({ticketCode})"
                : $"Cuadrilla Asignada ({ticketCode})";
            if (notifTitle.Length > 200) notifTitle = notifTitle[..200];

            var notifLoc = string.IsNullOrWhiteSpace(incident.Location) ? canton : incident.Location;
            if (notifLoc.Length > 250) notifLoc = notifLoc[..250];
            var notifCat = newsCategory.Length > 60 ? newsCategory[..60] : newsCategory;
            var notifDesc = noteDetail.Length > 500 ? noteDetail[..500] : noteDetail;

            _context.Notifications.Add(new Notification
            {
                Title = notifTitle,
                Category = notifCat,
                Location = notifLoc,
                Date = DateTime.Now.ToString("dd/MM/yyyy"),
                Time = DateTime.Now.ToString("HH:mm"),
                RiskLevel = string.Equals(incident.Priority, "Alta", StringComparison.OrdinalIgnoreCase)
                    ? "RIESGO ALTO"
                    : "RIESGO MEDIO",
                Description = notifDesc,
                Recommendation = nextNorm == "resuelto"
                    ? "Incidente marcado como resuelto por la municipalidad."
                    : "Cuadrilla municipal asignada o en camino al sitio.",
                Status = statusLabel,
                CreatedAt = DateTime.UtcNow
            });
        }

        await _context.SaveChangesAsync();

        await _hubContext.Clients.All.SendAsync("IncidentsUpdated", new
        {
            action = "statusUpdated",
            id = incident.Id,
            status = incident.Status,
            ticketCode = incident.TicketCode,
            category = incident.Category,
            location = incident.Location,
            institutionalNote = incident.InstitutionalNote
        });

        if (statusNotificationCreated)
        {
            await _hubContext.Clients.All.SendAsync("NotificationsUpdated");
        }
        if (previousStatus != dto.Status && (nextNorm == "en atención" || nextNorm == "resuelto"))
        {
            await _hubContext.Clients.All.SendAsync("NewsUpdated");
        }

        return Ok(new
        {
            incident.Id,
            incident.Status,
            incident.InstitutionalNote,
            message = $"Estado de incidente #{id} actualizado a '{dto.Status}'."
        });
    }

    // POST: api/incidents/5/vote
    [Authorize]
    [HttpPost("{id:int}/vote")]
    public async Task<IActionResult> VoteIncident(int id, [FromBody] VoteIncidentDto dto)
    {
        if (string.Equals(User.FindFirstValue("userType"), "Official", StringComparison.OrdinalIgnoreCase))
        {
            return StatusCode(403, new { message = "Solo los vecinos pueden respaldar reportes ciudadanos." });
        }

        var incident = await _context.Incidents
            .Include(i => i.Photos)
            .FirstOrDefaultAsync(i => i.Id == id);
        if (incident == null)
        {
            return NotFound(new { message = $"Incidente #{id} no encontrado." });
        }

        if (dto.Increment)
        {
            incident.Votes++;
        }
        else
        {
            incident.Votes = Math.Max(0, incident.Votes - 1);
        }

        await _context.SaveChangesAsync();

        await _hubContext.Clients.All.SendAsync("IncidentsUpdated", new
        {
            action = "voted",
            id = incident.Id,
            votes = incident.Votes
        });

        return Ok(new
        {
            incident.Id,
            incident.Votes,
            message = dto.Increment ? "Respaldo comunitario registrado." : "Respaldo retirado."
        });
    }

    // POST: api/incidents/5/comments
    [HttpPost("{id:int}/comments")]
    public async Task<IActionResult> AddComment(int id, [FromBody] CreateCommentDto dto)
    {
        var incident = await _context.Incidents
            .Include(i => i.Photos)
            .FirstOrDefaultAsync(i => i.Id == id);
        if (incident == null)
        {
            return NotFound(new { message = $"Incidente #{id} no encontrado." });
        }

        var comment = new IncidentComment
        {
            IncidentId = id,
            Author = string.IsNullOrWhiteSpace(dto.Author) ? "Vecino anónimo" : dto.Author.Trim(),
            Text = dto.Text.Trim(),
            Photo = dto.Photo,
            Date = DateTime.Now.ToString("yyyy-MM-dd HH:mm"),
            CreatedAt = DateTime.UtcNow
        };

        _context.IncidentComments.Add(comment);
        await _context.SaveChangesAsync();

        await _hubContext.Clients.All.SendAsync("IncidentsUpdated", new
        {
            action = "commented",
            id = incident.Id
        });

        return Ok(new
        {
            comment.Id,
            comment.Author,
            comment.Text,
            comment.Photo,
            comment.Date,
            message = "Observación vecinal agregada exitosamente."
        });
    }

    // POST: api/incidents/wipe
    // Permite realizar un barrido completo de datos para pruebas limpias de flujo
    [Authorize(Policy = "OfficialOnly")]
    [HttpPost("wipe")]
    public async Task<IActionResult> WipeIncidents()
    {
        _context.IncidentPhotos.RemoveRange(_context.IncidentPhotos);
        _context.IncidentComments.RemoveRange(_context.IncidentComments);
        _context.Incidents.RemoveRange(_context.Incidents);
        await _context.SaveChangesAsync();

        try
        {
            await _context.Database.ExecuteSqlRawAsync("DBCC CHECKIDENT ('Incidents', RESEED, 0);");
        }
        catch { }

        await _hubContext.Clients.All.SendAsync("IncidentsUpdated", new
        {
            action = "wiped"
        });

        return Ok(new
        {
            success = true,
            totalRemaining = 0,
            message = "Barrido de datos ejecutado exitosamente. La base de datos está en cero para pruebas completas."
        });
    }
}

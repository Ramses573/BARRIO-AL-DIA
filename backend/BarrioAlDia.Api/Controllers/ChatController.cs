using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using BarrioAlDia.Api.Data;
using BarrioAlDia.Api.DTOs;
using BarrioAlDia.Api.Hubs;
using BarrioAlDia.Api.Models;

namespace BarrioAlDia.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ChatController : ControllerBase
{
    private readonly BarrioDbContext _context;
    private readonly IHubContext<ChatHub> _hubContext;

    private const string AdminChannelCode = "ADMIN-ONLY";

    private static bool IsAdminChannel(string? ticketCode) =>
        string.Equals((ticketCode ?? string.Empty).Trim(), AdminChannelCode, StringComparison.OrdinalIgnoreCase);

    private bool IsOfficialUser() =>
        User?.Identity?.IsAuthenticated == true &&
        User.HasClaim("userType", "Official");

    private async Task<bool> CanAccessTicketChannelAsync(string? rawTicketCode)
    {
        var code = (rawTicketCode ?? "GENERAL").Trim().ToUpperInvariant();
        if (code == "GENERAL" || code.StartsWith("EMERGENCIA-", StringComparison.Ordinal)) return true;
        if (IsAdminChannel(code)) return IsOfficialUser();
        if (IsOfficialUser()) return true;
        if (User?.Identity?.IsAuthenticated != true) return false;

        var currentUsername = (User.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? User.Identity?.Name ?? string.Empty).Trim();
        var currentFullName = (User.FindFirstValue("fullName") ?? string.Empty).Trim();

        var incident = await _context.Incidents
            .AsNoTracking()
            .FirstOrDefaultAsync(i => i.TicketCode != null && i.TicketCode.ToUpper() == code);

        if (incident == null) return false;

        if (!string.IsNullOrWhiteSpace(incident.ReporterUsername))
        {
            return string.Equals(incident.ReporterUsername.Trim(), currentUsername, StringComparison.OrdinalIgnoreCase);
        }

        return !string.IsNullOrWhiteSpace(incident.ReporterName) &&
               !string.IsNullOrWhiteSpace(currentFullName) &&
               string.Equals(incident.ReporterName.Trim(), currentFullName, StringComparison.OrdinalIgnoreCase);
    }

    public ChatController(BarrioDbContext context, IHubContext<ChatHub> hubContext)
    {
        _context = context;
        _hubContext = hubContext;
    }

    // GET: api/chat/ticket/{ticketCode}
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [HttpGet("ticket/{ticketCode}")]
    public async Task<IActionResult> GetMessagesByTicket(string ticketCode)
    {
        Response.Headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
        Response.Headers["Pragma"] = "no-cache";
        Response.Headers["Expires"] = "0";

        var code = ticketCode.Trim().ToUpper();
        if (!await CanAccessTicketChannelAsync(code))
        {
            return Forbid();
        }

        var messages = await _context.ChatMessages
            .Where(m => m.TicketCode.ToUpper() == code)
            .OrderBy(m => m.SentAt)
            .Select(m => new ChatMessageDto
            {
                Id = m.Id,
                TicketCode = m.TicketCode,
                SenderName = m.SenderName,
                SenderRole = m.SenderRole,
                MessageType = m.MessageType,
                Content = m.Content,
                AudioDurationSeconds = m.AudioDurationSeconds,
                SentAt = m.SentAt,
                IsRead = m.IsRead
            })
            .ToListAsync();

        return Ok(messages);
    }

    // POST: api/chat/send
    [HttpPost("send")]
    public async Task<IActionResult> SendMessage([FromBody] SendChatMessageDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        if (!await CanAccessTicketChannelAsync(dto.TicketCode))
        {
            return Forbid();
        }

        var message = new ChatMessage
        {
            TicketCode = dto.TicketCode.Trim().ToUpper(),
            SenderName = dto.SenderName.Trim(),
            SenderRole = dto.SenderRole.Trim(),
            MessageType = dto.MessageType.Trim(), // "Text" o "Audio"
            Content = dto.Content,
            AudioDurationSeconds = dto.AudioDurationSeconds,
            SentAt = DateTime.UtcNow,
            IsRead = false
        };

        _context.ChatMessages.Add(message);
        await _context.SaveChangesAsync();

        var resultDto = new ChatMessageDto
        {
            Id = message.Id,
            TicketCode = message.TicketCode,
            SenderName = message.SenderName,
            SenderRole = message.SenderRole,
            MessageType = message.MessageType,
            Content = message.Content,
            AudioDurationSeconds = message.AudioDurationSeconds,
            SentAt = message.SentAt,
            IsRead = message.IsRead
        };

        // Broadcast en tiempo real vía SignalR (canal admin solo al grupo ADMIN-ONLY)
        if (IsAdminChannel(message.TicketCode))
        {
            await _hubContext.Clients.Group(AdminChannelCode).SendAsync("ReceiveMessage", resultDto);
        }
        else
        {
            await _hubContext.Clients.All.SendAsync("ReceiveMessage", resultDto);
        }

        return Ok(resultDto);
    }

    // POST: api/chat/mark-read
    [HttpPost("mark-read")]
    public async Task<IActionResult> MarkMessagesAsRead([FromBody] MarkChatReadDto dto)
    {
        var code = (dto.TicketCode ?? "GENERAL").Trim().ToUpper();
        if (!await CanAccessTicketChannelAsync(code))
        {
            return Forbid();
        }
        var reader = (dto.ReaderName ?? string.Empty).Trim();

        var unread = await _context.ChatMessages
            .Where(m => m.TicketCode.ToUpper() == code && !m.IsRead &&
                        (string.IsNullOrEmpty(reader) || m.SenderName != reader))
            .ToListAsync();

        if (unread.Count > 0)
        {
            foreach (var msg in unread)
            {
                msg.IsRead = true;
            }
            await _context.SaveChangesAsync();

            await _hubContext.Clients.All.SendAsync("MessagesRead", new
            {
                ticketCode = code,
                readerName = reader,
                readIds = unread.Select(m => m.Id).ToList()
            });
        }

        return Ok(new { updated = unread.Count });
    }

    // POST: api/chat/upload-audio
    [HttpPost("upload-audio")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadAudioFile([FromForm] IFormFile? file, [FromForm] string ticketCode, [FromForm] int? durationSeconds)
    {
        if (!await CanAccessTicketChannelAsync(ticketCode))
        {
            return Forbid();
        }

        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "Archivo de audio no provisto o vacío." });
        }

        // Crear directorio de audios si no existe
        var uploadsDir = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", "audios");
        if (!Directory.Exists(uploadsDir))
        {
            Directory.CreateDirectory(uploadsDir);
        }

        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrEmpty(ext)) ext = ".webm";
        var fileName = $"audio_{DateTime.UtcNow.Ticks}_{Guid.NewGuid().ToString()[..6]}{ext}";
        var filePath = Path.Combine(uploadsDir, fileName);

        using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        var audioUrl = $"/audios/{fileName}";

        return Ok(new
        {
            audioUrl,
            fileName,
            durationSeconds = durationSeconds ?? 5
        });
    }

    // POST: api/chat/upload-media (Foto, Video o Audio adjunto como evidencia en chat)
    [HttpPost("upload-media")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(26_214_400)]
    public async Task<IActionResult> UploadMediaFile([FromForm] IFormFile? file, [FromForm] string ticketCode)
    {
        if (!await CanAccessTicketChannelAsync(ticketCode))
        {
            return Forbid();
        }

        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "Archivo no provisto o vacío." });
        }

        if (file.Length > 25 * 1024 * 1024)
        {
            return BadRequest(new { message = "El archivo supera el límite máximo de 25 MB." });
        }

        var ext = (Path.GetExtension(file.FileName) ?? string.Empty).ToLowerInvariant();
        var contentType = (file.ContentType ?? string.Empty).ToLowerInvariant();

        var imageExts = new[] { ".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".heic", ".heif", ".avif", ".svg", ".tif", ".tiff", ".ico" };
        var videoExts = new[] { ".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi", ".3gp", ".wmv", ".flv", ".mpeg", ".mpg", ".ogv" };
        var audioExts = new[] { ".mp3", ".m4a", ".wav", ".ogg", ".aac", ".opus", ".flac", ".wma", ".amr", ".3ga", ".caf", ".aiff" };

        string mediaType;
        if (imageExts.Contains(ext) || contentType.StartsWith("image/"))
        {
            mediaType = "Photo";
            if (string.IsNullOrEmpty(ext)) ext = ".jpg";
        }
        else if (audioExts.Contains(ext) || contentType.StartsWith("audio/"))
        {
            mediaType = "Audio";
            if (string.IsNullOrEmpty(ext)) ext = ".m4a";
        }
        else if (videoExts.Contains(ext) || contentType.StartsWith("video/"))
        {
            mediaType = "Video";
            if (string.IsNullOrEmpty(ext)) ext = ".mp4";
        }
        else
        {
            return BadRequest(new { message = $"Formato no soportado ({ext})." });
        }

        var uploadsDir = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", "uploads", "chat");
        if (!Directory.Exists(uploadsDir))
        {
            Directory.CreateDirectory(uploadsDir);
        }

        var fileName = $"chat_{mediaType.ToLowerInvariant()}_{DateTime.UtcNow.Ticks}_{Guid.NewGuid().ToString()[..6]}{ext}";
        var filePath = Path.Combine(uploadsDir, fileName);

        using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        var url = $"/uploads/chat/{fileName}";
        return Ok(new
        {
            url,
            mediaType,
            fileName
        });
    }

    // POST: api/chat/wipe
    [Authorize(Policy = "OfficialOnly")]
    [HttpPost("wipe")]
    public async Task<IActionResult> WipeAllChatMessages()
    {
        await _context.Database.ExecuteSqlRawAsync("DELETE FROM ChatMessages");
        await _hubContext.Clients.All.SendAsync("ChatWiped");
        return Ok(new { message = "Barrido completo de mensajes de chat ejecutado." });
    }
}

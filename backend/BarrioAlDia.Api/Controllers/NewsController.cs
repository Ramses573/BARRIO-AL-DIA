using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Security.Claims;
using System.Text.RegularExpressions;
using System.Xml.Linq;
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
public class NewsController : ControllerBase
{
    private readonly BarrioDbContext _context;
    private readonly IHubContext<ChatHub> _hubContext;
    private readonly IHttpClientFactory _httpClientFactory;

    private static readonly Dictionary<string, (DateTime ExpiresAt, List<ExternalNewsDto> Items)> _externalCache = new();
    private static readonly object _cacheLock = new();

    public NewsController(BarrioDbContext context, IHubContext<ChatHub> hubContext, IHttpClientFactory httpClientFactory)
    {
        _context = context;
        _hubContext = hubContext;
        _httpClientFactory = httpClientFactory;
    }

    private bool IsOfficialUser() =>
        User?.Identity?.IsAuthenticated == true &&
        User.HasClaim("userType", "Official");

    private static NewsDto MapToDto(NewsArticle n, List<NewsReaction>? allReactions = null, string? currentUser = null)
    {
        var articleReactions = allReactions?.Where(r => r.NewsArticleId == n.Id).ToList() ?? new List<NewsReaction>();
        var counts = new Dictionary<string, int>
        {
            ["useful"] = articleReactions.Count(r => r.ReactionType == "useful"),
            ["affects"] = articleReactions.Count(r => r.ReactionType == "affects"),
            ["thanks"] = articleReactions.Count(r => r.ReactionType == "thanks")
        };
        var userReaction = string.IsNullOrWhiteSpace(currentUser)
            ? null
            : articleReactions.FirstOrDefault(r => string.Equals(r.Username, currentUser, StringComparison.OrdinalIgnoreCase))?.ReactionType;

        return new NewsDto
        {
            Id = n.Id,
            Title = n.Title,
            Summary = n.Summary,
            Content = n.Content,
            Category = n.Category,
            Canton = n.Canton,
            District = n.District,
            AuthorEntity = n.AuthorEntity,
            PublishedAt = n.PublishedAt,
            IsUrgent = n.IsUrgent,
            ImageUrl = n.ImageUrl,
            VideoUrl = n.VideoUrl,
            OfficialLink = n.OfficialLink,
            Lat = n.Lat,
            Lng = n.Lng,
            IsApproved = n.IsApproved,
            SubmittedBy = n.SubmittedBy,
            Reactions = counts,
            UserReaction = userReaction
        };
    }

    // GET: api/news
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [HttpGet]
    public async Task<IActionResult> GetNews(
        [FromQuery] string? canton,
        [FromQuery] string? category,
        [FromQuery] bool? urgentOnly)
    {
        Response.Headers["Cache-Control"] = "no-cache, no-store, must-revalidate";
        Response.Headers["Pragma"] = "no-cache";
        Response.Headers["Expires"] = "0";
        var query = _context.NewsArticles.Where(n => n.IsApproved).AsQueryable();

        if (!string.IsNullOrWhiteSpace(canton) && !canton.Trim().Equals("todos", StringComparison.OrdinalIgnoreCase))
        {
            var cLower = canton.Trim().ToLower();
            query = query.Where(n => n.Canton.ToLower().Contains(cLower) || n.Canton == "General");
        }

        if (!string.IsNullOrWhiteSpace(category) && !category.Trim().Equals("todos", StringComparison.OrdinalIgnoreCase))
        {
            var catLower = category.Trim().ToLower();
            query = query.Where(n => n.Category.ToLower() == catLower);
        }

        if (urgentOnly.HasValue && urgentOnly.Value)
        {
            query = query.Where(n => n.IsUrgent);
        }

        var articles = await query
            .OrderByDescending(n => n.IsUrgent)
            .ThenByDescending(n => n.PublishedAt)
            .ToListAsync();

        var ids = articles.Select(a => a.Id).ToList();
        var reactions = ids.Count > 0
            ? await _context.NewsReactions.Where(r => ids.Contains(r.NewsArticleId)).ToListAsync()
            : new List<NewsReaction>();
        var currentUser = User.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? User.Identity?.Name;

        var list = articles.Select(a => MapToDto(a, reactions, currentUser)).ToList();

        return Ok(list);
    }

    // GET: api/news/pending
    [Authorize(Policy = "OfficialOnly")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [HttpGet("pending")]
    public async Task<IActionResult> GetPendingNews()
    {
        var pendingArticles = await _context.NewsArticles
            .Where(n => !n.IsApproved)
            .OrderByDescending(n => n.PublishedAt)
            .ToListAsync();

        var list = pendingArticles.Select(n => MapToDto(n)).ToList();

        return Ok(list);
    }

    // GET: api/news/external?canton=todos
    [HttpGet("external")]
    public async Task<IActionResult> GetExternalLocalNews([FromQuery] string? canton = "todos")
    {
        var key = string.IsNullOrWhiteSpace(canton) ? "todos" : canton.Trim().ToLowerInvariant();
        lock (_cacheLock)
        {
            if (_externalCache.TryGetValue(key, out var cached) && cached.ExpiresAt > DateTime.UtcNow)
            {
                return Ok(cached.Items);
            }
        }

        var targets = key switch
        {
            "cartago" => new[] { ("Cartago", "Cartago Costa Rica") },
            "turrialba" => new[] { ("Turrialba", "Turrialba Costa Rica") },
            "tarrazú" or "tarrazu" => new[] { ("Tarrazú", "Tarrazu Costa Rica") },
            _ => new[]
            {
                ("Cartago", "Cartago Costa Rica"),
                ("Turrialba", "Turrialba Costa Rica"),
                ("Tarrazú", "Tarrazu Costa Rica")
            }
        };

        var results = new List<ExternalNewsDto>();
        var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(8);
        client.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (compatible; BarrioAlDia/1.0)");

        foreach (var (cantonName, queryText) in targets)
        {
            try
            {
                var rssUrl = $"https://news.google.com/rss/search?q={Uri.EscapeDataString(queryText)}&hl=es-419&gl=CR&ceid=CR:es-419";
                var xml = await client.GetStringAsync(rssUrl);
                var doc = XDocument.Parse(xml);
                var items = doc.Descendants("item").Take(35);
                var cantonResults = new List<ExternalNewsDto>();

                foreach (var item in items)
                {
                    var rawTitle = WebUtility.HtmlDecode(item.Element("title")?.Value ?? "").Trim();
                    var link = (item.Element("link")?.Value ?? "").Trim();
                    var pubRaw = item.Element("pubDate")?.Value;
                    var source = WebUtility.HtmlDecode(item.Element("source")?.Value ?? "Google Noticias CR").Trim();
                    var descRaw = WebUtility.HtmlDecode(item.Element("description")?.Value ?? "");

                    if (string.IsNullOrWhiteSpace(rawTitle) || string.IsNullOrWhiteSpace(link)) continue;

                    // Limpiar sufijo " - Fuente" del titular ya que mostramos la fuente en su propio chip
                    var title = rawTitle;
                    if (!string.IsNullOrWhiteSpace(source))
                    {
                        var dashSuffix = $" - {source}";
                        var pipeSuffix = $" | {source}";
                        if (title.EndsWith(dashSuffix, StringComparison.OrdinalIgnoreCase))
                        {
                            title = title[..^dashSuffix.Length].Trim();
                        }
                        else if (title.EndsWith(pipeSuffix, StringComparison.OrdinalIgnoreCase))
                        {
                            title = title[..^pipeSuffix.Length].Trim();
                        }
                    }

                    var cleanSummary = Regex.Replace(descRaw, "<.*?>", " ").Trim();
                    cleanSummary = Regex.Replace(cleanSummary, @"\s+", " ");

                    // Google News RSS suele repetir el titular + fuente dentro de <description>; evitar duplicarlo
                    var normTitle = Regex.Replace(title, @"[\W_]+", "").ToLowerInvariant();
                    var normRawTitle = Regex.Replace(rawTitle, @"[\W_]+", "").ToLowerInvariant();
                    var normSummary = Regex.Replace(cleanSummary, @"[\W_]+", "").ToLowerInvariant();
                    if (string.IsNullOrWhiteSpace(cleanSummary) ||
                        normSummary == normTitle ||
                        normSummary == normRawTitle ||
                        normSummary.StartsWith(normTitle, StringComparison.Ordinal))
                    {
                        cleanSummary = string.Empty;
                    }
                    else if (cleanSummary.Length > 200)
                    {
                        cleanSummary = cleanSummary[..197] + "...";
                    }

                    DateTime.TryParse(pubRaw, out var pubDate);
                    if (pubDate == default) pubDate = DateTime.UtcNow;

                    var idHash = Convert.ToHexString(
                        System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(link))
                    )[..12].ToLowerInvariant();

                    cantonResults.Add(new ExternalNewsDto
                    {
                        Id = $"ext-{idHash}",
                        Title = title,
                        Summary = cleanSummary,
                        Link = link,
                        Source = source,
                        Canton = cantonName,
                        PublishedAt = pubDate.ToUniversalTime()
                    });
                }

                var cantonKeyword = cantonName.Replace("ú", "u").ToLowerInvariant();
                var filteredCanton = cantonResults
                    .Where(x => ($"{x.Title} {x.Summary}").Replace("ú", "u").ToLowerInvariant().Contains(cantonKeyword))
                    .ToList();
                var pool = filteredCanton.Count > 0 ? filteredCanton : cantonResults;
                results.AddRange(pool.OrderByDescending(x => x.PublishedAt).Take(targets.Length == 1 ? 15 : 6));
            }
            catch
            {
                // Ignorar fallo temporal de un feed RSS
            }
        }

        var ordered = results
            .GroupBy(x => Regex.Replace(x.Title, @"[\W_]+", "").ToLowerInvariant())
            .Select(g => g.First())
            .OrderByDescending(x => x.PublishedAt)
            .Take(18)
            .ToList();

        lock (_cacheLock)
        {
            _externalCache[key] = (DateTime.UtcNow.AddMinutes(3), ordered);
        }

        return Ok(ordered);
    }

    // GET: api/news/{id}
    [HttpGet("{id}")]
    public async Task<IActionResult> GetNewsById(int id)
    {
        var news = await _context.NewsArticles.FindAsync(id);
        if (news == null)
        {
            return NotFound(new { message = $"Noticia con ID {id} no encontrada." });
        }

        var reactions = await _context.NewsReactions.Where(r => r.NewsArticleId == id).ToListAsync();
        var currentUser = User.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? User.Identity?.Name;

        return Ok(MapToDto(news, reactions, currentUser));
    }

    // POST: api/news/{id}/react
    [Authorize]
    [HttpPost("{id}/react")]
    public async Task<IActionResult> ReactToNews(int id, [FromBody] ReactNewsDto dto)
    {
        if (string.Equals(User.FindFirstValue("userType"), "Official", StringComparison.OrdinalIgnoreCase))
        {
            return StatusCode(403, new { message = "Solo los vecinos pueden reaccionar en el boletín." });
        }

        var allowed = new[] { "useful", "affects", "thanks" };
        var rType = (dto?.ReactionType ?? string.Empty).Trim().ToLowerInvariant();
        if (!allowed.Contains(rType))
        {
            return BadRequest(new { message = "Tipo de reacción inválido." });
        }

        var news = await _context.NewsArticles.FindAsync(id);
        if (news == null)
        {
            return NotFound(new { message = $"Noticia con ID {id} no encontrada." });
        }

        var username = (User.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? User.Identity?.Name ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(username))
        {
            return Unauthorized(new { message = "Usuario no autenticado." });
        }

        var existing = await _context.NewsReactions
            .FirstOrDefaultAsync(r => r.NewsArticleId == id && r.Username.ToLower() == username.ToLower());

        string? activeReaction = rType;
        if (existing != null)
        {
            if (existing.ReactionType == rType)
            {
                _context.NewsReactions.Remove(existing);
                activeReaction = null;
            }
            else
            {
                existing.ReactionType = rType;
                existing.CreatedAt = DateTime.UtcNow;
            }
        }
        else
        {
            _context.NewsReactions.Add(new NewsReaction
            {
                NewsArticleId = id,
                Username = username,
                ReactionType = rType,
                CreatedAt = DateTime.UtcNow
            });
        }

        await _context.SaveChangesAsync();
        await _hubContext.Clients.All.SendAsync("NewsUpdated");

        var updatedReactions = await _context.NewsReactions.Where(r => r.NewsArticleId == id).ToListAsync();
        var dtoResult = MapToDto(news, updatedReactions, username);

        return Ok(new
        {
            reactions = dtoResult.Reactions,
            userReaction = activeReaction
        });
    }

    // POST: api/news
    [Authorize]
    [HttpPost]
    public async Task<IActionResult> CreateNews([FromBody] CreateNewsDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var isOfficial = IsOfficialUser();
        var username = User.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? User.Identity?.Name ?? "usuario";
        var fullName = User.FindFirstValue("fullName") ?? username;

        var article = new NewsArticle
        {
            Title = dto.Title.Trim(),
            Summary = string.IsNullOrWhiteSpace(dto.Summary) ? dto.Title.Trim() : dto.Summary.Trim(),
            Content = dto.Content.Trim(),
            Category = dto.Category,
            Canton = dto.Canton,
            District = dto.District ?? string.Empty,
            AuthorEntity = isOfficial
                ? dto.AuthorEntity
                : $"Aporte Vecinal • {fullName}",
            PublishedAt = DateTime.UtcNow,
            IsUrgent = isOfficial && dto.IsUrgent,
            ImageUrl = dto.ImageUrl,
            VideoUrl = dto.VideoUrl,
            OfficialLink = dto.OfficialLink,
            Lat = dto.Lat,
            Lng = dto.Lng,
            IsApproved = isOfficial,
            SubmittedBy = username
        };

        _context.NewsArticles.Add(article);
        await _context.SaveChangesAsync();

        if (article.IsApproved)
        {
            await _hubContext.Clients.All.SendAsync("NewsUpdated");
        }

        return CreatedAtAction(nameof(GetNewsById), new { id = article.Id }, MapToDto(article));
    }

    // POST: api/news/{id}/approve
    [Authorize(Policy = "OfficialOnly")]
    [HttpPost("{id}/approve")]
    public async Task<IActionResult> ApproveNews(int id)
    {
        var article = await _context.NewsArticles.FindAsync(id);
        if (article == null)
        {
            return NotFound(new { message = $"Noticia con ID {id} no encontrada." });
        }

        article.IsApproved = true;
        article.PublishedAt = DateTime.UtcNow;
        await _context.SaveChangesAsync();

        await _hubContext.Clients.All.SendAsync("NewsUpdated");
        return Ok(MapToDto(article));
    }

    // POST: api/news/wipe
    [Authorize(Policy = "OfficialOnly")]
    [HttpPost("wipe")]
    public async Task<IActionResult> WipeAllNews()
    {
        await _context.Database.ExecuteSqlRawAsync("DELETE FROM NewsArticles");
        await _hubContext.Clients.All.SendAsync("NewsUpdated");
        return Ok(new { message = "Barrido de datos de Boletín Cantonal ejecutado." });
    }

    // DELETE: api/news/{id}
    [Authorize(Policy = "OfficialOnly")]
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteNews(int id)
    {
        var article = await _context.NewsArticles.FindAsync(id);
        if (article == null)
        {
            return NotFound(new { message = $"Noticia con ID {id} no encontrada." });
        }

        _context.NewsArticles.Remove(article);
        await _context.SaveChangesAsync();
        await _hubContext.Clients.All.SendAsync("NewsUpdated");

        return NoContent();
    }
}

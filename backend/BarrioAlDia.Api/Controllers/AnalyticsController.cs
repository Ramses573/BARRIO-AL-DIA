using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using BarrioAlDia.Api.Data;

namespace BarrioAlDia.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AnalyticsController : ControllerBase
{
    private readonly BarrioDbContext _context;

    public AnalyticsController(BarrioDbContext context)
    {
        _context = context;
    }

    // GET: api/analytics/summary
    [HttpGet("summary")]
    public async Task<IActionResult> GetSummary()
    {
        var incidents = await _context.Incidents.AsNoTracking().ToListAsync();

        var total = incidents.Count;
        var pending = incidents.Count(i => i.Status == "Pendiente");
        var inProgress = incidents.Count(i => i.Status == "En atención" || i.Status == "En proceso");
        var resolved = incidents.Count(i => i.Status == "Resuelto");
        var resolutionRate = total > 0 ? (int)Math.Round((double)resolved / total * 100) : 0;

        static string DetectCanton(Models.Incident i)
        {
            var l = (i.Location ?? string.Empty).ToLowerInvariant();
            if (l.Contains("turrialba") || l.Contains("el mora") || l.Contains("la suiza")) return "turrialba";
            if (l.Contains("tarrazú") || l.Contains("tarrazu") || l.Contains("san marcos") || l.Contains("marcos")) return "tarrazu";
            if (l.Contains("cartago") || l.Contains("san blas") || l.Contains("carmen") || l.Contains("dique")) return "cartago";

            if (i.Lat != 0 || i.Lng != 0)
            {
                var lat = (double)i.Lat;
                var lng = (double)i.Lng;
                var dCartago = Math.Pow(lat - 9.8644, 2) + Math.Pow(lng - (-83.9194), 2);
                var dTurrialba = Math.Pow(lat - 9.9056, 2) + Math.Pow(lng - (-83.6836), 2);
                var dTarrazu = Math.Pow(lat - 9.6594, 2) + Math.Pow(lng - (-84.0222), 2);

                if (dTurrialba <= dCartago && dTurrialba <= dTarrazu) return "turrialba";
                if (dTarrazu <= dCartago && dTarrazu <= dTurrialba) return "tarrazu";
                return "cartago";
            }

            var code = (i.TicketCode ?? string.Empty).ToUpperInvariant();
            if (code.Contains("-TURR-")) return "turrialba";
            if (code.Contains("-TARZ-")) return "tarrazu";
            return "cartago";
        }

        // Distribución Cantonal
        var cartagoCount = incidents.Count(i => DetectCanton(i) == "cartago");
        var turrialbaCount = incidents.Count(i => DetectCanton(i) == "turrialba");
        var tarrazuCount = incidents.Count(i => DetectCanton(i) == "tarrazu");

        // Desglose por categoría
        var categories = new[]
        {
            new { name = "Inundación", color = "#3182ce", count = incidents.Count(i => i.Category == "Inundación") },
            new { name = "Accidente", color = "#e53e3e", count = incidents.Count(i => i.Category == "Accidente") },
            new { name = "Poste sin luz", color = "#805ad5", count = incidents.Count(i => i.Category == "Poste sin luz") },
            new { name = "Incendio", color = "#dd6b20", count = incidents.Count(i => i.Category == "Incendio") },
            new { name = "Calles dañadas", color = "#d97706", count = incidents.Count(i => i.Category == "Calles dañadas") },
            new { name = "Inseguridad", color = "#4f46e5", count = incidents.Count(i => i.Category == "Inseguridad") }
        };

        return Ok(new
        {
            total,
            pending,
            inProgress,
            resolved,
            resolutionRate,
            cantons = new
            {
                cartago = new { count = cartagoCount, percentage = total > 0 ? (int)Math.Round((double)cartagoCount / total * 100) : 0 },
                turrialba = new { count = turrialbaCount, percentage = total > 0 ? (int)Math.Round((double)turrialbaCount / total * 100) : 0 },
                tarrazu = new { count = tarrazuCount, percentage = total > 0 ? (int)Math.Round((double)tarrazuCount / total * 100) : 0 }
            },
            categories
        });
    }
}

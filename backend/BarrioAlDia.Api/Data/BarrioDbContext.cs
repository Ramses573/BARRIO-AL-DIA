using Microsoft.EntityFrameworkCore;
using BarrioAlDia.Api.Models;

namespace BarrioAlDia.Api.Data;

public class BarrioDbContext : DbContext
{
    public BarrioDbContext(DbContextOptions<BarrioDbContext> options) : base(options)
    {
    }

    public DbSet<Incident> Incidents => Set<Incident>();
    public DbSet<IncidentComment> IncidentComments => Set<IncidentComment>();
    public DbSet<IncidentPhoto> IncidentPhotos => Set<IncidentPhoto>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<OfficialUser> OfficialUsers => Set<OfficialUser>();
    public DbSet<NewsArticle> NewsArticles => Set<NewsArticle>();
    public DbSet<NewsReaction> NewsReactions => Set<NewsReaction>();
    public DbSet<ChatMessage> ChatMessages => Set<ChatMessage>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // Relaciones
        modelBuilder.Entity<Incident>()
            .HasMany(i => i.Comments)
            .WithOne(c => c.Incident)
            .HasForeignKey(c => c.IncidentId)
            .OnDelete(DeleteBehavior.Cascade);

        modelBuilder.Entity<Incident>()
            .HasMany(i => i.Photos)
            .WithOne(p => p.Incident)
            .HasForeignKey(p => p.IncidentId)
            .OnDelete(DeleteBehavior.Cascade);

        // Precisiones numéricas
        modelBuilder.Entity<Incident>()
            .Property(i => i.Lat)
            .HasPrecision(9, 6);

        modelBuilder.Entity<Incident>()
            .Property(i => i.Lng)
            .HasPrecision(9, 6);
    }
}

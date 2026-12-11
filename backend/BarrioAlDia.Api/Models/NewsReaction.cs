using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace BarrioAlDia.Api.Models;

[Table("NewsReactions")]
public class NewsReaction
{
    [Key]
    public int Id { get; set; }

    public int NewsArticleId { get; set; }

    [ForeignKey(nameof(NewsArticleId))]
    public NewsArticle? NewsArticle { get; set; }

    [Required]
    [MaxLength(100)]
    public string Username { get; set; } = string.Empty;

    [Required]
    [MaxLength(20)]
    public string ReactionType { get; set; } = "useful"; // "useful", "affects", "thanks"

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

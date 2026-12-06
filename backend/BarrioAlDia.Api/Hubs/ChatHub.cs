using Microsoft.AspNetCore.SignalR;
using BarrioAlDia.Api.DTOs;

namespace BarrioAlDia.Api.Hubs;

public class ChatHub : Hub
{
    private const string AdminChannelCode = "ADMIN-ONLY";

    private bool IsOfficialUser() =>
        Context.User?.Identity?.IsAuthenticated == true &&
        Context.User.HasClaim("userType", "Official");

    // Unirse al canal de un ticket específico
    public async Task JoinTicketChat(string ticketCode)
    {
        var normalized = (ticketCode ?? string.Empty).Trim().ToUpperInvariant();
        if (normalized == AdminChannelCode && !IsOfficialUser())
        {
            return;
        }
        await Groups.AddToGroupAsync(Context.ConnectionId, normalized);
    }

    // Salir del canal del ticket
    public async Task LeaveTicketChat(string ticketCode)
    {
        var normalized = (ticketCode ?? string.Empty).Trim().ToUpperInvariant();
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, normalized);
    }

    // Enviar mensaje o audio en tiempo real al grupo del ticket
    public async Task SendMessage(ChatMessageDto message)
    {
        var normalized = (message.TicketCode ?? string.Empty).Trim().ToUpperInvariant();
        if (normalized == AdminChannelCode && !IsOfficialUser())
        {
            return;
        }
        await Clients.Group(normalized).SendAsync("ReceiveMessage", message);
    }
}

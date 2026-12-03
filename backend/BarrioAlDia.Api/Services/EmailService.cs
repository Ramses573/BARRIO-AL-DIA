using System.Net;
using System.Net.Mail;

namespace BarrioAlDia.Api.Services;

public class EmailService
{
    private readonly IConfiguration _config;
    private readonly ILogger<EmailService> _logger;

    public EmailService(IConfiguration config, ILogger<EmailService> logger)
    {
        _config = config;
        _logger = logger;
    }

    public async Task<bool> SendWelcomeEmailAsync(string toEmail, string fullName, string username, string userType)
    {
        var host = _config["Email:Host"] ?? "smtp.gmail.com";
        var port = int.TryParse(_config["Email:Port"], out var parsedPort) ? parsedPort : 587;
        var user = _config["Email:User"];
        var password = _config["Email:Password"];
        var fromName = _config["Email:FromName"] ?? "Barrio al Día";

        if (string.IsNullOrWhiteSpace(user) || string.IsNullOrWhiteSpace(password))
        {
            _logger.LogInformation("SMTP no configurado (Email:User / Email:Password vacíos). Se omitió el envío de bienvenida a {Email}.", toEmail);
            return false;
        }

        try
        {
            using var client = new SmtpClient(host, port)
            {
                EnableSsl = true,
                Credentials = new NetworkCredential(user, password),
                Timeout = 10000
            };

            var roleLabel = string.Equals(userType, "Citizen", StringComparison.OrdinalIgnoreCase)
                ? "Vecino Comunitario"
                : "Funcionario Municipal";

            var safeName = WebUtility.HtmlEncode(fullName);
            var safeUser = WebUtility.HtmlEncode(username);

            using var message = new MailMessage
            {
                From = new MailAddress(user, fromName),
                Subject = "Bienvenido a Barrio al Día • Cuenta creada",
                IsBodyHtml = true,
                Body = $@"
                <div style=""font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;"">
                  <h2 style=""color: #0284c7; margin-top: 0;"">¡Bienvenido a Barrio al Día, {safeName}!</h2>
                  <p style=""color: #334155; line-height: 1.6;"">
                    Tu cuenta ha sido registrada exitosamente como <strong>{roleLabel}</strong>.
                  </p>
                  <div style=""background: #f8fafc; padding: 14px 16px; border-radius: 8px; margin: 16px 0;"">
                    <p style=""margin: 4px 0; color: #0f172a;""><strong>Usuario:</strong> {safeUser}</p>
                    <p style=""margin: 4px 0; color: #0f172a;""><strong>Correo:</strong> {WebUtility.HtmlEncode(toEmail)}</p>
                  </div>
                  <p style=""color: #64748b; font-size: 13px; margin-bottom: 0;"">
                    Ya puedes iniciar sesión tanto en la plataforma web como en la aplicación móvil.
                  </p>
                </div>"
            };
            message.To.Add(toEmail);

            await client.SendMailAsync(message);
            _logger.LogInformation("Correo de bienvenida enviado a {Email}.", toEmail);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "No se pudo enviar el correo de bienvenida a {Email}.", toEmail);
            return false;
        }
    }
}

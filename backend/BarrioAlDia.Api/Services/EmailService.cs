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

    public async Task<bool> SendEmailChangeVerificationAsync(
        string toEmail,
        string fullName,
        string verificationCode,
        string verificationLink)
    {
        var host = _config["Email:Host"] ?? "smtp.gmail.com";
        var port = int.TryParse(_config["Email:Port"], out var parsedPort) ? parsedPort : 587;
        var user = _config["Email:User"];
        var password = _config["Email:Password"];
        var fromName = _config["Email:FromName"] ?? "Barrio al Día";

        if (string.IsNullOrWhiteSpace(user) || string.IsNullOrWhiteSpace(password))
        {
            _logger.LogInformation("SMTP no configurado. Se omitió el envío de verificación de cambio de correo a {Email}.", toEmail);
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

            var safeName = WebUtility.HtmlEncode(fullName);
            var safeEmail = WebUtility.HtmlEncode(toEmail);
            var safeCode = WebUtility.HtmlEncode(verificationCode);
            var safeLink = WebUtility.HtmlEncode(verificationLink);

            using var message = new MailMessage
            {
                From = new MailAddress(user, fromName),
                Subject = "Barrio al Día • Verifica tu nuevo correo electrónico",
                IsBodyHtml = true,
                Body = $@"
                <div style=""font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;"">
                  <h2 style=""color: #0284c7; margin-top: 0;"">Verifica tu nuevo correo en Barrio al Día</h2>
                  <p style=""color: #334155; line-height: 1.6;"">
                    Hola <strong>{safeName}</strong>, solicitaste actualizar tu correo electrónico a <strong>{safeEmail}</strong>.
                  </p>
                  <div style=""text-align: center; margin: 22px 0;"">
                    <a href=""{safeLink}"" style=""display: inline-block; background: #0284c7; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 8px;"">
                      Verificar nuevo correo
                    </a>
                  </div>
                  <div style=""background: #f8fafc; padding: 14px 16px; border-radius: 8px; border: 1px solid #e2e8f0; margin: 16px 0;"">
                    <p style=""margin: 6px 0; color: #0f172a;""><strong>Código de verificación:</strong> <span style=""font-size: 18px; letter-spacing: 3px; color: #0284c7; font-weight: bold;"">{safeCode}</span></p>
                  </div>
                  <p style=""color: #475569; font-size: 13px; line-height: 1.5;"">
                    Ingresa este código de 6 dígitos en la ventana de tu perfil (Web o App Móvil) o haz clic en el botón de arriba para confirmar tu nuevo correo.
                  </p>
                </div>"
            };
            message.To.Add(toEmail);

            await client.SendMailAsync(message);
            _logger.LogInformation("Correo de verificación de cambio enviado a {Email}.", toEmail);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "No se pudo enviar el correo de verificación de cambio a {Email}.", toEmail);
            return false;
        }
    }

    public async Task<bool> SendWelcomeEmailAsync(
        string toEmail,
        string fullName,
        string username,
        string userType,
        string verificationCode,
        string tempPassword,
        string verificationLink)
    {
        var host = _config["Email:Host"] ?? "smtp.gmail.com";
        var port = int.TryParse(_config["Email:Port"], out var parsedPort) ? parsedPort : 587;
        var user = _config["Email:User"];
        var password = _config["Email:Password"];
        var fromName = _config["Email:FromName"] ?? "Barrio al Día";

        if (string.IsNullOrWhiteSpace(user) || string.IsNullOrWhiteSpace(password))
        {
            _logger.LogInformation("SMTP no configurado. Se omitió el envío de verificación a {Email}.", toEmail);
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
            var safeEmail = WebUtility.HtmlEncode(toEmail);
            var safeCode = WebUtility.HtmlEncode(verificationCode);
            var safePass = WebUtility.HtmlEncode(tempPassword);
            var safeLink = WebUtility.HtmlEncode(verificationLink);

            using var message = new MailMessage
            {
                From = new MailAddress(user, fromName),
                Subject = "Barrio al Día • Verifica tu cuenta y contraseña temporal",
                IsBodyHtml = true,
                Body = $@"
                <div style=""font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;"">
                  <h2 style=""color: #0284c7; margin-top: 0;"">Verifica tu cuenta en Barrio al Día</h2>
                  <p style=""color: #334155; line-height: 1.6;"">
                    Hola <strong>{safeName}</strong>, tu registro como <strong>{roleLabel}</strong> está casi listo.
                  </p>
                  <div style=""text-align: center; margin: 22px 0;"">
                    <a href=""{safeLink}"" style=""display: inline-block; background: #0284c7; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 8px;"">
                      Verificar mi cuenta
                    </a>
                  </div>
                  <div style=""background: #f8fafc; padding: 14px 16px; border-radius: 8px; border: 1px solid #e2e8f0; margin: 16px 0;"">
                    <p style=""margin: 6px 0; color: #0f172a;""><strong>Usuario:</strong> {safeUser}</p>
                    <p style=""margin: 6px 0; color: #0f172a;""><strong>Correo:</strong> {safeEmail}</p>
                    <p style=""margin: 6px 0; color: #0f172a;""><strong>Código de verificación:</strong> <span style=""font-size: 18px; letter-spacing: 3px; color: #0284c7; font-weight: bold;"">{safeCode}</span></p>
                    <p style=""margin: 6px 0; color: #0f172a;""><strong>Contraseña temporal:</strong> <code style=""background: #e2e8f0; padding: 2px 6px; border-radius: 4px; font-weight: bold;"">{safePass}</code></p>
                  </div>
                  <p style=""color: #475569; font-size: 13px; line-height: 1.5;"">
                    1. Haz clic en <strong>Verificar mi cuenta</strong> (o ingresa el código en la app).<br/>
                    2. Inicia sesión con tu usuario/correo y la <strong>contraseña temporal</strong>.<br/>
                    3. El sistema te pedirá crear una nueva contraseña personal al entrar.
                  </p>
                </div>"
            };
            message.To.Add(toEmail);

            await client.SendMailAsync(message);
            _logger.LogInformation("Correo de verificación enviado a {Email}.", toEmail);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "No se pudo enviar el correo de verificación a {Email}.", toEmail);
            return false;
        }
    }

    public async Task<bool> SendPasswordResetEmailAsync(
        string toEmail,
        string fullName,
        string username,
        string resetCode,
        string resetLink)
    {
        var host = _config["Email:Host"] ?? "smtp.gmail.com";
        var port = int.TryParse(_config["Email:Port"], out var parsedPort) ? parsedPort : 587;
        var user = _config["Email:User"];
        var password = _config["Email:Password"];
        var fromName = _config["Email:FromName"] ?? "Barrio al Día";

        if (string.IsNullOrWhiteSpace(user) || string.IsNullOrWhiteSpace(password))
        {
            _logger.LogInformation("SMTP no configurado. Se omitió el envío de recuperación a {Email}.", toEmail);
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

            var safeName = WebUtility.HtmlEncode(fullName);
            var safeUser = WebUtility.HtmlEncode(username);
            var safeCode = WebUtility.HtmlEncode(resetCode);
            var safeLink = WebUtility.HtmlEncode(resetLink);

            using var message = new MailMessage
            {
                From = new MailAddress(user, fromName),
                Subject = "Barrio al Día • Recuperación de contraseña",
                IsBodyHtml = true,
                Body = $@"
                <div style=""font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;"">
                  <h2 style=""color: #0284c7; margin-top: 0;"">Recuperación de contraseña</h2>
                  <p style=""color: #334155; line-height: 1.6;"">
                    Hola <strong>{safeName}</strong>, recibimos una solicitud para restablecer la contraseña de tu cuenta (<strong>{safeUser}</strong>).
                  </p>
                  <div style=""text-align: center; margin: 22px 0;"">
                    <a href=""{safeLink}"" style=""display: inline-block; background: #0284c7; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 8px;"">
                      Restablecer contraseña
                    </a>
                  </div>
                  <div style=""background: #f8fafc; padding: 14px 16px; border-radius: 8px; border: 1px solid #e2e8f0; margin: 16px 0;"">
                    <p style=""margin: 6px 0; color: #0f172a;""><strong>Código de recuperación:</strong> <span style=""font-size: 18px; letter-spacing: 3px; color: #0284c7; font-weight: bold;"">{safeCode}</span></p>
                    <p style=""margin: 6px 0; color: #64748b; font-size: 12px;"">Este código vence en 30 minutos.</p>
                  </div>
                  <p style=""color: #475569; font-size: 13px; margin-bottom: 0;"">
                    Si no solicitaste este cambio, puedes ignorar este correo.
                  </p>
                </div>"
            };
            message.To.Add(toEmail);

            await client.SendMailAsync(message);
            _logger.LogInformation("Correo de recuperación enviado a {Email}.", toEmail);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "No se pudo enviar el correo de recuperación a {Email}.", toEmail);
            return false;
        }
    }
}

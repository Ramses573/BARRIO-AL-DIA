using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Mail;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using BarrioAlDia.Api.Data;
using BarrioAlDia.Api.DTOs;
using BarrioAlDia.Api.Services;

namespace BarrioAlDia.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private static readonly PasswordHasher<Models.OfficialUser> _passwordHasher = new();
    private readonly BarrioDbContext _context;
    private readonly IConfiguration _config;
    private readonly EmailService _emailService;

    public AuthController(BarrioDbContext context, IConfiguration config, EmailService emailService)
    {
        _context = context;
        _config = config;
        _emailService = emailService;
    }

    // POST: api/auth/login
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Username) || string.IsNullOrWhiteSpace(dto.Password))
        {
            return BadRequest(new { message = "Usuario y contraseña requeridos." });
        }

        var username = dto.Username.Trim().ToLower();

        var official = await _context.OfficialUsers
            .FirstOrDefaultAsync(u => u.Username.ToLower() == username || u.Email.ToLower() == username);

        if (official == null || !VerifyPassword(official, dto.Password, out var needsRehash))
        {
            return Unauthorized(new { message = "Credenciales institucionales incorrectas." });
        }

        if (needsRehash)
        {
            official.PasswordHash = _passwordHasher.HashPassword(official, dto.Password);
            await _context.SaveChangesAsync();
        }

        if (!official.EmailVerified)
        {
            return StatusCode(403, new
            {
                requiresVerification = true,
                email = official.Email,
                message = "Debes verificar tu correo electrónico con el código enviado antes de iniciar sesión."
            });
        }

        // Generar Token JWT
        var token = GenerateJwtToken(official);

        return Ok(new AuthResponseDto
        {
            Token = token,
            Official = MapToDto(official)
        });
    }

    // PUT: api/auth/profile
    [Authorize]
    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile([FromBody] UpdateProfileDto dto)
    {
        var currentUsername = (User.FindFirstValue(JwtRegisteredClaimNames.Sub) ?? User.Identity?.Name)?.Trim().ToLower();
        var isOfficial = string.Equals(User.FindFirstValue("userType"), "Official", StringComparison.OrdinalIgnoreCase);

        if (string.IsNullOrEmpty(currentUsername))
        {
            return Unauthorized(new { message = "Token sin identidad válida." });
        }

        var requestedUsername = dto.Username?.Trim().ToLower();
        var targetUsername = isOfficial && !string.IsNullOrEmpty(requestedUsername)
            ? requestedUsername
            : currentUsername;

        var user = await _context.OfficialUsers.FirstOrDefaultAsync(u =>
            (isOfficial && dto.Id.HasValue && u.Id == dto.Id.Value) ||
            u.Username.ToLower() == targetUsername);

        if (user == null)
        {
            return NotFound(new { message = "Usuario no encontrado en la base de datos." });
        }

        if (!isOfficial && !string.Equals(user.Username, currentUsername, StringComparison.OrdinalIgnoreCase))
        {
            return Forbid();
        }

        if (!string.IsNullOrWhiteSpace(dto.FullName)) user.FullName = dto.FullName.Trim();
        if (isOfficial && !string.IsNullOrWhiteSpace(dto.Role)) user.Role = dto.Role.Trim();
        if (isOfficial && !string.IsNullOrWhiteSpace(dto.Entity)) user.Entity = dto.Entity.Trim();

        var emailChanged = false;
        if (!string.IsNullOrWhiteSpace(dto.Email))
        {
            var newEmail = dto.Email.Trim().ToLower();
            if (!string.Equals(newEmail, user.Email, StringComparison.OrdinalIgnoreCase))
            {
                var (isValidEmail, emailError) = await ValidateEmailDomainAsync(newEmail);
                if (!isValidEmail)
                {
                    return BadRequest(new { message = emailError });
                }

                var emailInUse = await _context.OfficialUsers.AnyAsync(u =>
                    u.Id != user.Id && u.Email.ToLower() == newEmail);
                if (emailInUse)
                {
                    return Conflict(new { message = $"El correo '{newEmail}' ya está registrado en otra cuenta." });
                }

                user.Email = newEmail;
                user.EmailVerified = false;
                user.VerificationCode = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
                user.VerificationExpiresAt = DateTime.UtcNow.AddHours(24);
                emailChanged = true;
            }
        }

        if (isOfficial && !string.IsNullOrWhiteSpace(dto.BadgeNumber)) user.BadgeNumber = dto.BadgeNumber.Trim();
        if (!string.IsNullOrWhiteSpace(dto.Password)) user.PasswordHash = _passwordHasher.HashPassword(user, dto.Password);
        if (dto.AvatarUrl != null) user.AvatarUrl = dto.AvatarUrl.Trim();
        if (dto.PhoneNumber != null) user.PhoneNumber = dto.PhoneNumber.Trim();
        if (dto.Canton != null) user.Canton = dto.Canton.Trim();
        if (dto.District != null) user.District = dto.District.Trim();
        if (dto.Neighborhood != null) user.Neighborhood = dto.Neighborhood.Trim();
        if (dto.Bio != null) user.Bio = dto.Bio.Trim();
        if (dto.WorkSchedule != null) user.WorkSchedule = dto.WorkSchedule.Trim();
        if (dto.EmergencyContact != null) user.EmergencyContact = dto.EmergencyContact.Trim();
        if (isOfficial && !string.IsNullOrWhiteSpace(dto.UserType)) user.UserType = dto.UserType.Trim();

        await _context.SaveChangesAsync();

        var resultDto = MapToDto(user);
        if (emailChanged && !string.IsNullOrWhiteSpace(user.VerificationCode))
        {
            var publicWeb = _config["Frontend:PublicUrl"] ?? "https://madrenzo.tail8f3798.ts.net";
            var verificationLink = $"{publicWeb.TrimEnd('/')}/verify?email={Uri.EscapeDataString(user.Email)}&code={user.VerificationCode}";
            var emailSent = await _emailService.SendEmailChangeVerificationAsync(
                user.Email,
                user.FullName,
                user.VerificationCode,
                verificationLink
            );
            resultDto.RequiresEmailVerification = true;
            resultDto.EmailVerificationSent = emailSent;
        }

        return Ok(resultDto);
    }

    private static readonly HashSet<string> AllowedAvatarExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp"
    };
    private const long MaxAvatarBytes = 5 * 1024 * 1024;

    // POST: api/auth/upload-avatar
    [Authorize]
    [HttpPost("upload-avatar")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadAvatar([FromForm] IFormFile? file)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest(new { message = "Imagen no provista o vacía." });
        }

        if (file.Length > MaxAvatarBytes)
        {
            return BadRequest(new { message = "La imagen supera el tamaño máximo permitido de 5 MB." });
        }

        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrEmpty(ext)) ext = ".jpg";
        if (!AllowedAvatarExtensions.Contains(ext))
        {
            return BadRequest(new { message = "Formato no permitido. Usa JPG, PNG o WebP." });
        }

        var avatarsDir = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", "avatars");
        if (!Directory.Exists(avatarsDir))
        {
            Directory.CreateDirectory(avatarsDir);
        }

        var fileName = $"avatar_{DateTime.UtcNow.Ticks}_{Guid.NewGuid().ToString()[..6]}{ext.ToLowerInvariant()}";
        var filePath = Path.Combine(avatarsDir, fileName);

        using (var stream = new FileStream(filePath, FileMode.Create))
        {
            await file.CopyToAsync(stream);
        }

        return Ok(new
        {
            avatarUrl = $"/avatars/{fileName}",
            fileName
        });
    }

    // GET: api/auth/officials
    [Authorize(Policy = "OfficialOnly")]
    [HttpGet("officials")]
    public async Task<IActionResult> GetOfficials()
    {
        var list = await _context.OfficialUsers
            .Where(o => o.IsActive)
            .ToListAsync();

        return Ok(list.Select(MapToDto).ToList());
    }

    // POST: api/auth/register
    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterOfficialDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Username) || string.IsNullOrWhiteSpace(dto.Email))
        {
            return BadRequest(new { message = "Nombre de usuario y correo electrónico requeridos." });
        }

        var username = dto.Username.Trim().ToLower();
        var email = dto.Email.Trim().ToLower();

        var (isValidEmail, emailError) = await ValidateEmailDomainAsync(email);
        if (!isValidEmail)
        {
            return BadRequest(new { message = emailError });
        }

        if (!IsValidCostaRicaPhone(dto.PhoneNumber))
        {
            return BadRequest(new { message = "Si ingresas teléfono, debe tener 8 dígitos válidos de Costa Rica." });
        }

        var existingByUsername = await _context.OfficialUsers.FirstOrDefaultAsync(u => u.Username.ToLower() == username);
        var existingByEmail = await _context.OfficialUsers.FirstOrDefaultAsync(u => u.Email.ToLower() == email);

        if (existingByUsername != null && existingByUsername.EmailVerified)
        {
            return Conflict(new { message = $"El usuario '{username}' ya se encuentra registrado." });
        }

        if (existingByEmail != null && existingByEmail.EmailVerified)
        {
            return Conflict(new { message = $"El correo '{email}' ya se encuentra registrado." });
        }

        if (existingByUsername != null && existingByEmail != null && existingByUsername.Id != existingByEmail.Id)
        {
            return Conflict(new { message = $"El usuario '{username}' ya está asociado a otro registro pendiente." });
        }

        var verificationCode = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
        var tempPassword = GenerateTempPassword();

        var unverifiedExisting = existingByEmail ?? existingByUsername;
        Models.OfficialUser official;

        if (unverifiedExisting != null)
        {
            official = unverifiedExisting;
            official.Username = username;
            official.Email = email;
            official.FullName = string.IsNullOrWhiteSpace(dto.FullName) ? username : dto.FullName.Trim();
            official.Role = string.IsNullOrWhiteSpace(dto.Role) ? official.Role : dto.Role.Trim();
            official.Entity = string.IsNullOrWhiteSpace(dto.Entity) ? official.Entity : dto.Entity.Trim();
            if (!string.IsNullOrWhiteSpace(dto.PhoneNumber)) official.PhoneNumber = dto.PhoneNumber.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Canton)) official.Canton = dto.Canton.Trim();
            if (!string.IsNullOrWhiteSpace(dto.District)) official.District = dto.District.Trim();
            if (!string.IsNullOrWhiteSpace(dto.Neighborhood)) official.Neighborhood = dto.Neighborhood.Trim();
            official.VerificationCode = verificationCode;
            official.VerificationExpiresAt = DateTime.UtcNow.AddHours(24);
            official.MustChangePassword = true;
            official.PasswordHash = _passwordHasher.HashPassword(official, tempPassword);
        }
        else
        {
            official = new Models.OfficialUser
            {
                Username = username,
                FullName = string.IsNullOrWhiteSpace(dto.FullName) ? username : dto.FullName.Trim(),
                Role = string.IsNullOrWhiteSpace(dto.Role) ? "Administrador Municipal" : dto.Role.Trim(),
                Entity = string.IsNullOrWhiteSpace(dto.Entity) ? "Municipalidad de Cartago" : dto.Entity.Trim(),
                Email = email,
                BadgeNumber = string.IsNullOrWhiteSpace(dto.BadgeNumber) ? $"ADM-{DateTime.UtcNow.Ticks % 10000}" : dto.BadgeNumber.Trim(),
                AvatarUrl = dto.AvatarUrl?.Trim(),
                PhoneNumber = dto.PhoneNumber?.Trim() ?? string.Empty,
                Canton = dto.Canton?.Trim() ?? string.Empty,
                District = dto.District?.Trim() ?? string.Empty,
                Neighborhood = dto.Neighborhood?.Trim() ?? string.Empty,
                Bio = dto.Bio?.Trim() ?? string.Empty,
                WorkSchedule = dto.WorkSchedule?.Trim() ?? string.Empty,
                EmergencyContact = dto.EmergencyContact?.Trim() ?? string.Empty,
                UserType = string.IsNullOrWhiteSpace(dto.UserType) ? "Official" : dto.UserType.Trim(),
                PasswordHash = string.Empty,
                IsActive = true,
                EmailVerified = false,
                VerificationCode = verificationCode,
                VerificationExpiresAt = DateTime.UtcNow.AddHours(24),
                MustChangePassword = true,
                CreatedAt = DateTime.UtcNow
            };
            official.PasswordHash = _passwordHasher.HashPassword(official, tempPassword);
            _context.OfficialUsers.Add(official);
        }

        await _context.SaveChangesAsync();

        var publicWeb = _config["Frontend:PublicUrl"] ?? "https://madrenzo.tail8f3798.ts.net";
        var verificationLink = $"{publicWeb.TrimEnd('/')}/verify?email={Uri.EscapeDataString(official.Email)}&code={verificationCode}";

        var emailSent = await _emailService.SendWelcomeEmailAsync(
            official.Email,
            official.FullName,
            official.Username,
            official.UserType,
            verificationCode,
            tempPassword,
            verificationLink
        );

        return Ok(new
        {
            requiresVerification = true,
            emailSent,
            email = official.Email,
            username = official.Username,
            message = "Cuenta creada. Revisa tu correo para verificar la cuenta con el enlace/código y obtener tu contraseña temporal."
        });
    }

    // POST: api/auth/verify-email
    [HttpPost("verify-email")]
    public async Task<IActionResult> VerifyEmail([FromBody] VerifyEmailDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Email) || string.IsNullOrWhiteSpace(dto.Code))
        {
            return BadRequest(new { message = "Correo y código de verificación requeridos." });
        }

        var emailClean = dto.Email.Trim().ToLower();
        var codeClean = dto.Code.Trim();

        var user = await _context.OfficialUsers.FirstOrDefaultAsync(u =>
            u.Email.ToLower() == emailClean || u.Username.ToLower() == emailClean);

        if (user == null)
        {
            return NotFound(new { message = "No existe ninguna cuenta asociada a ese correo." });
        }

        if (user.EmailVerified)
        {
            return Ok(new { verified = true, message = "La cuenta ya estaba verificada. Inicia sesión con tu contraseña temporal." });
        }

        if (user.VerificationCode != codeClean || !user.VerificationExpiresAt.HasValue || user.VerificationExpiresAt.Value < DateTime.UtcNow)
        {
            return BadRequest(new { message = "El código de verificación es incorrecto o ha expirado." });
        }

        user.EmailVerified = true;
        user.VerificationCode = null;
        user.VerificationExpiresAt = null;
        await _context.SaveChangesAsync();

        return Ok(new
        {
            verified = true,
            email = user.Email,
            username = user.Username,
            message = "Cuenta verificada correctamente. Ya puedes iniciar sesión con tu contraseña temporal."
        });
    }

    // POST: api/auth/change-password
    [Authorize]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.CurrentPassword) || string.IsNullOrWhiteSpace(dto.NewPassword))
        {
            return BadRequest(new { message = "Debes ingresar la contraseña actual y la nueva contraseña." });
        }

        if (!IsStrongPassword(dto.NewPassword, out var resetPassError))
        {
            return BadRequest(new { message = resetPassError });
        }

        if (dto.CurrentPassword == dto.NewPassword)
        {
            return BadRequest(new { message = "La nueva contraseña debe ser distinta de la temporal." });
        }

        var usernameClaim = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
        if (string.IsNullOrWhiteSpace(usernameClaim))
        {
            return Unauthorized(new { message = "Sesión inválida." });
        }

        var user = await _context.OfficialUsers.FirstOrDefaultAsync(u => u.Username.ToLower() == usernameClaim.ToLower());
        if (user == null)
        {
            return NotFound(new { message = "Usuario no encontrado." });
        }

        if (!VerifyPassword(user, dto.CurrentPassword, out _))
        {
            return BadRequest(new { message = "La contraseña actual/temporal no es correcta." });
        }

        user.PasswordHash = _passwordHasher.HashPassword(user, dto.NewPassword.Trim());
        user.MustChangePassword = false;
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            official = MapToDto(user),
            message = "Contraseña actualizada correctamente."
        });
    }

    // POST: api/auth/forgot-password
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Email))
        {
            return BadRequest(new { message = "Ingresa tu correo electrónico o usuario." });
        }

        var identifier = dto.Email.Trim().ToLower();
        var user = await _context.OfficialUsers.FirstOrDefaultAsync(u =>
            u.Email.ToLower() == identifier || u.Username.ToLower() == identifier);

        if (user == null || string.IsNullOrWhiteSpace(user.Email))
        {
            return Ok(new
            {
                sent = true,
                message = "Si la cuenta existe, recibirás un correo con el código de recuperación."
            });
        }

        var resetCode = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
        user.VerificationCode = resetCode;
        user.VerificationExpiresAt = DateTime.UtcNow.AddMinutes(30);
        await _context.SaveChangesAsync();

        var publicWeb = _config["Frontend:PublicUrl"] ?? "https://madrenzo.tail8f3798.ts.net";
        var resetLink = $"{publicWeb.TrimEnd('/')}/reset-password?email={Uri.EscapeDataString(user.Email)}&code={resetCode}";

        await _emailService.SendPasswordResetEmailAsync(
            user.Email,
            user.FullName,
            user.Username,
            resetCode,
            resetLink
        );

        return Ok(new
        {
            sent = true,
            email = user.Email,
            message = "Si la cuenta existe, recibirás un correo con el código de recuperación."
        });
    }

    // POST: api/auth/reset-password
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Email) || string.IsNullOrWhiteSpace(dto.Code) || string.IsNullOrWhiteSpace(dto.NewPassword))
        {
            return BadRequest(new { message = "Correo, código y nueva contraseña requeridos." });
        }

        if (!IsStrongPassword(dto.NewPassword, out var resetPassError))
        {
            return BadRequest(new { message = resetPassError });
        }

        var identifier = dto.Email.Trim().ToLower();
        var codeClean = dto.Code.Trim();

        var user = await _context.OfficialUsers.FirstOrDefaultAsync(u =>
            u.Email.ToLower() == identifier || u.Username.ToLower() == identifier);

        if (user == null || user.VerificationCode != codeClean || !user.VerificationExpiresAt.HasValue || user.VerificationExpiresAt.Value < DateTime.UtcNow)
        {
            return BadRequest(new { message = "El código de recuperación es incorrecto o ha expirado." });
        }

        user.PasswordHash = _passwordHasher.HashPassword(user, dto.NewPassword.Trim());
        user.EmailVerified = true;
        user.MustChangePassword = false;
        user.VerificationCode = null;
        user.VerificationExpiresAt = null;
        await _context.SaveChangesAsync();

        return Ok(new
        {
            success = true,
            message = "Contraseña restablecida correctamente. Ya puedes iniciar sesión."
        });
    }

    private static bool IsValidCostaRicaPhone(string? phone)
    {
        if (string.IsNullOrWhiteSpace(phone)) return true;
        var digits = Regex.Replace(phone, @"[\s\-()]+", "");
        return Regex.IsMatch(digits, @"^\d{8}$");
    }

    private static bool IsStrongPassword(string? password, out string error)
    {
        var clean = (password ?? string.Empty).Trim();
        if (clean.Length < 8 || !Regex.IsMatch(clean, "[A-Za-z]") || !Regex.IsMatch(clean, "[0-9]"))
        {
            error = "La contraseña debe tener al menos 8 caracteres, incluyendo una letra y un número.";
            return false;
        }
        error = string.Empty;
        return true;
    }

    private static string GenerateTempPassword()
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
        var suffix = new char[6];
        for (var i = 0; i < suffix.Length; i++)
        {
            suffix[i] = chars[RandomNumberGenerator.GetInt32(chars.Length)];
        }
        return $"Barrio#{new string(suffix)}!";
    }

    private static readonly HashSet<string> BlockedEmailDomains = new(StringComparer.OrdinalIgnoreCase)
    {
        "example.com", "example.org", "example.net", "test.com", "localhost",
        "mailinator.com", "tempmail.com", "10minutemail.com", "yopmail.com",
        "guerrillamail.com", "sharklasers.com", "trashmail.com"
    };

    private static readonly HashSet<string> AllowedEmailDomains = new(StringComparer.OrdinalIgnoreCase)
    {
        "cuc.cr", "gmail.com", "googlemail.com", "outlook.com", "outlook.es",
        "hotmail.com", "hotmail.es", "live.com", "msn.com", "yahoo.com", "yahoo.es",
        "icloud.com", "me.com", "proton.me", "protonmail.com", "zoho.com",
        "ucr.ac.cr", "una.ac.cr", "uned.ac.cr", "itcr.ac.cr", "tec.ac.cr",
        "estudiantec.cr", "utn.ac.cr", "ulatina.cr",
        "muni-carta.go.cr", "muniturrialba.go.cr", "munitarrazu.go.cr"
    };

    private static async Task<(bool IsValid, string ErrorMessage)> ValidateEmailDomainAsync(string email)
    {
        if (!Regex.IsMatch(email, @"^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$") || !MailAddress.TryCreate(email, out var parsed))
        {
            return (false, "El formato del correo electrónico no es válido.");
        }

        var domain = parsed.Host.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(domain) || BlockedEmailDomains.Contains(domain))
        {
            return (false, $"El dominio '{domain}' no está permitido. Usa un correo real.");
        }

        if (AllowedEmailDomains.Contains(domain))
        {
            return (true, string.Empty);
        }

        try
        {
            var addresses = await Dns.GetHostAddressesAsync(domain).WaitAsync(TimeSpan.FromSeconds(3));
            if (addresses.Length > 0)
            {
                return (true, string.Empty);
            }
        }
        catch (TimeoutException)
        {
            return (true, string.Empty);
        }
        catch
        {
            // Algunos dominios institucionales solo tienen registro MX o www.<dominio>
        }

        try
        {
            var wwwAddresses = await Dns.GetHostAddressesAsync($"www.{domain}").WaitAsync(TimeSpan.FromSeconds(3));
            if (wwwAddresses.Length > 0)
            {
                return (true, string.Empty);
            }
        }
        catch (TimeoutException)
        {
            return (true, string.Empty);
        }
        catch
        {
            // Ignorar y devolver error abajo
        }

        return (false, $"El dominio '{domain}' no existe o no puede recibir correos.");
    }

    private static OfficialDto MapToDto(Models.OfficialUser u) => new()
    {
        Id = u.Id,
        Username = u.Username,
        FullName = u.FullName,
        Role = u.Role,
        Entity = u.Entity,
        Email = u.Email,
        BadgeNumber = u.BadgeNumber,
        AvatarUrl = u.AvatarUrl,
        PhoneNumber = u.PhoneNumber,
        Canton = u.Canton,
        District = u.District,
        Neighborhood = u.Neighborhood,
        Bio = u.Bio,
        WorkSchedule = u.WorkSchedule,
        EmergencyContact = u.EmergencyContact,
        UserType = u.UserType,
        EmailVerified = u.EmailVerified,
        MustChangePassword = u.MustChangePassword
    };

    private static bool VerifyPassword(Models.OfficialUser official, string password, out bool needsRehash)
    {
        needsRehash = false;
        if (string.IsNullOrEmpty(official.PasswordHash)) return false;

        if (!official.PasswordHash.StartsWith("AQAAAA", StringComparison.Ordinal))
        {
            return false;
        }

        var result = _passwordHasher.VerifyHashedPassword(official, official.PasswordHash, password);
        if (result == PasswordVerificationResult.SuccessRehashNeeded)
        {
            needsRehash = true;
            return true;
        }
        return result == PasswordVerificationResult.Success;
    }

    private string GenerateJwtToken(Models.OfficialUser official)
    {
        var key = _config["Jwt:Key"]
            ?? throw new InvalidOperationException("Jwt:Key no configurado.");
        var securityKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key));
        var credentials = new SigningCredentials(securityKey, SecurityAlgorithms.HmacSha256);

        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, official.Username),
            new Claim(JwtRegisteredClaimNames.Email, official.Email),
            new Claim(ClaimTypes.NameIdentifier, official.Id.ToString()),
            new Claim(ClaimTypes.Name, official.Username),
            new Claim("role", official.Role),
            new Claim("userType", official.UserType ?? "Official"),
            new Claim("entity", official.Entity),
            new Claim("fullName", official.FullName),
            new Claim("badge", official.BadgeNumber)
        };

        var token = new JwtSecurityToken(
            issuer: _config["Jwt:Issuer"] ?? "BarrioAlDiaApi",
            audience: _config["Jwt:Audience"] ?? "BarrioAlDiaClients",
            claims: claims,
            expires: DateTime.UtcNow.AddDays(7),
            signingCredentials: credentials);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}

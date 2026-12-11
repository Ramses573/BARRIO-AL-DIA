using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using BarrioAlDia.Api.Data;
using BarrioAlDia.Api.Hubs;
using BarrioAlDia.Api.Services;

Directory.CreateDirectory(Path.Combine(Directory.GetCurrentDirectory(), "wwwroot"));
var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://0.0.0.0:5000");

// Configuración de Base de Datos SQL Server con Entity Framework Core
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection") 
    ?? "Server=(localdb)\\MSSQLLocalDB;Database=BarrioAlDiaDb;Trusted_Connection=True;MultipleActiveResultSets=true;TrustServerCertificate=True";

builder.Services.AddDbContext<BarrioDbContext>(options =>
    options.UseSqlServer(connectionString));

// Configuración de Controladores y SignalR en tiempo real
builder.Services.AddControllers();
builder.Services.AddSignalR();
builder.Services.AddHttpClient();
builder.Services.AddScoped<EmailService>();

// Configuración de CORS restringida a los orígenes autorizados (Vercel, Tailscale Funnel y red local)
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        policy.SetIsOriginAllowed(origin =>
              {
                  if (!Uri.TryCreate(origin, UriKind.Absolute, out var uri)) return false;
                  var host = uri.Host;
                  return host.Equals("barrio-al-dia.vercel.app", StringComparison.OrdinalIgnoreCase)
                      || host.Equals("madrenzo.tail8f3798.ts.net", StringComparison.OrdinalIgnoreCase)
                      || host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
                      || host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase)
                      || host.StartsWith("192.168.", StringComparison.OrdinalIgnoreCase)
                      || host.StartsWith("10.", StringComparison.OrdinalIgnoreCase);
              })
              .AllowAnyMethod()
              .AllowAnyHeader()
              .AllowCredentials();
    });
});

// Autenticación y validación JWT (prioriza User Secrets / variables de entorno; clave efímera si falta en entorno local)
var jwtKey = builder.Configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(jwtKey))
{
    jwtKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48));
    builder.Configuration["Jwt:Key"] = jwtKey;
}
var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "BarrioAlDiaApi";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "BarrioAlDiaClients";

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtIssuer,
            ValidAudience = jwtAudience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey))
        };
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var accessToken = context.Request.Query["access_token"];
                var path = context.HttpContext.Request.Path;
                if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/chatHub"))
                {
                    context.Token = accessToken;
                }
                return Task.CompletedTask;
            }
        };
    });
builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("OfficialOnly", policy =>
        policy.RequireAuthenticatedUser()
              .RequireClaim("userType", "Official"));
});

// Swagger / OpenAPI
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "Barrio al Día - API Oficial",
        Version = "v1",
        Description = "API REST en .NET 9 para la gestión de incidencias vecinales y despacho municipal de Costa Rica (CUC Emprendedores TI-155)"
    });

    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Description = "Encabezado de autorización JWT. Ejemplo: 'Bearer {token}'",
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.ApiKey,
        Scheme = "Bearer"
    });

    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

// Pipeline de Middleware
app.UseCors("AllowFrontend");
app.UseAuthentication();
app.UseAuthorization();

var audiosPath = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", "audios");
if (!Directory.Exists(audiosPath))
{
    Directory.CreateDirectory(audiosPath);
}

var avatarsPath = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot", "avatars");
if (!Directory.Exists(avatarsPath))
{
    Directory.CreateDirectory(avatarsPath);
}

var contentTypeProvider = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider();
contentTypeProvider.Mappings[".m4a"] = "audio/mp4";
contentTypeProvider.Mappings[".mp4"] = "video/mp4";
contentTypeProvider.Mappings[".m4v"] = "video/mp4";
contentTypeProvider.Mappings[".mov"] = "video/quicktime";
contentTypeProvider.Mappings[".mkv"] = "video/x-matroska";
contentTypeProvider.Mappings[".avi"] = "video/x-msvideo";
contentTypeProvider.Mappings[".3gp"] = "video/3gpp";
contentTypeProvider.Mappings[".wmv"] = "video/x-ms-wmv";
contentTypeProvider.Mappings[".webm"] = "video/webm";
contentTypeProvider.Mappings[".m4a"] = "audio/mp4";
contentTypeProvider.Mappings[".aac"] = "audio/aac";
contentTypeProvider.Mappings[".opus"] = "audio/opus";
contentTypeProvider.Mappings[".flac"] = "audio/flac";
contentTypeProvider.Mappings[".amr"] = "audio/amr";
contentTypeProvider.Mappings[".caf"] = "audio/x-caf";
contentTypeProvider.Mappings[".wav"] = "audio/wav";
contentTypeProvider.Mappings[".ogg"] = "audio/ogg";
contentTypeProvider.Mappings[".mp3"] = "audio/mpeg";
contentTypeProvider.Mappings[".heic"] = "image/heic";
contentTypeProvider.Mappings[".heif"] = "image/heif";
contentTypeProvider.Mappings[".avif"] = "image/avif";

app.UseStaticFiles(new StaticFileOptions
{
    ContentTypeProvider = contentTypeProvider,
    ServeUnknownFileTypes = true,
    DefaultContentType = "application/octet-stream",
    OnPrepareResponse = ctx =>
    {
        ctx.Context.Response.Headers["Access-Control-Allow-Origin"] = "*";
    }
});

var frontendDistPath = new[]
{
    Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), "frontend", "dist")),
    Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), "..", "..", "frontend", "dist"))
}.FirstOrDefault(Directory.Exists);

if (!string.IsNullOrEmpty(frontendDistPath))
{
    app.UseDefaultFiles(new DefaultFilesOptions
    {
        FileProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(frontendDistPath)
    });
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(frontendDistPath),
        ContentTypeProvider = contentTypeProvider,
        ServeUnknownFileTypes = false
    });
}

if (app.Environment.IsDevelopment())
{
    app.UseWhen(
        ctx => ctx.Request.Host.Host is "localhost" or "127.0.0.1"
            || ctx.Request.Host.Host.EndsWith(".ts.net", StringComparison.OrdinalIgnoreCase),
        swaggerApp =>
        {
            swaggerApp.UseSwagger();
            swaggerApp.UseSwaggerUI(c =>
            {
                c.SwaggerEndpoint("/swagger/v1/swagger.json", "Barrio al Día API v1");
                c.RoutePrefix = "swagger";
            });
        });
}

// Endpoint de verificación de salud
app.MapGet("/api", () => Results.Ok(new
{
    service = "Barrio al Día .NET 9 Web API",
    status = "Online",
    timestamp = DateTime.UtcNow,
    documentation = "/swagger",
    database = "SQL Server (MSSQLLocalDB)",
    academic = "Colegio Universitario de Cartago - TI-155"
}));

if (string.IsNullOrEmpty(frontendDistPath))
{
    app.MapGet("/", () => Results.Ok(new
    {
        service = "Barrio al Día .NET 9 Web API",
        status = "Online",
        timestamp = DateTime.UtcNow,
        documentation = "/swagger",
        database = "SQL Server (MSSQLLocalDB)",
        academic = "Colegio Universitario de Cartago - TI-155"
    }));
}

app.MapGet("/api/health", async (BarrioDbContext db) =>
{
    var count = await db.ChatMessages.CountAsync();
    return Results.Ok(new
    {
        status = "Healthy",
        serverTime = DateTime.UtcNow,
        database = "Connected",
        totalChatMessages = count
    });
});

// Aplicar creación y seed data de base de datos SQL Server
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<BarrioDbContext>();
    try
    {
        db.Database.EnsureCreated();
        db.Database.ExecuteSqlRaw(@"
            IF COL_LENGTH('OfficialUsers', 'AvatarUrl') IS NULL ALTER TABLE OfficialUsers ADD AvatarUrl NVARCHAR(300) NULL;
            IF COL_LENGTH('OfficialUsers', 'PhoneNumber') IS NULL ALTER TABLE OfficialUsers ADD PhoneNumber NVARCHAR(30) NOT NULL DEFAULT '';
            IF COL_LENGTH('OfficialUsers', 'Canton') IS NULL ALTER TABLE OfficialUsers ADD Canton NVARCHAR(60) NOT NULL DEFAULT '';
            IF COL_LENGTH('OfficialUsers', 'District') IS NULL ALTER TABLE OfficialUsers ADD District NVARCHAR(80) NOT NULL DEFAULT '';
            IF COL_LENGTH('OfficialUsers', 'Neighborhood') IS NULL ALTER TABLE OfficialUsers ADD Neighborhood NVARCHAR(100) NOT NULL DEFAULT '';
            IF COL_LENGTH('OfficialUsers', 'Bio') IS NULL ALTER TABLE OfficialUsers ADD Bio NVARCHAR(300) NOT NULL DEFAULT '';
            IF COL_LENGTH('OfficialUsers', 'WorkSchedule') IS NULL ALTER TABLE OfficialUsers ADD WorkSchedule NVARCHAR(100) NOT NULL DEFAULT '';
            IF COL_LENGTH('OfficialUsers', 'EmergencyContact') IS NULL ALTER TABLE OfficialUsers ADD EmergencyContact NVARCHAR(120) NOT NULL DEFAULT '';
            IF COL_LENGTH('OfficialUsers', 'UserType') IS NULL ALTER TABLE OfficialUsers ADD UserType NVARCHAR(30) NOT NULL DEFAULT 'Official';
            IF COL_LENGTH('OfficialUsers', 'EmailVerified') IS NULL ALTER TABLE OfficialUsers ADD EmailVerified BIT NOT NULL DEFAULT 1;
            IF COL_LENGTH('OfficialUsers', 'VerificationCode') IS NULL ALTER TABLE OfficialUsers ADD VerificationCode NVARCHAR(20) NULL;
            IF COL_LENGTH('OfficialUsers', 'VerificationExpiresAt') IS NULL ALTER TABLE OfficialUsers ADD VerificationExpiresAt DATETIME2 NULL;
            IF COL_LENGTH('OfficialUsers', 'MustChangePassword') IS NULL ALTER TABLE OfficialUsers ADD MustChangePassword BIT NOT NULL DEFAULT 0;
            IF COL_LENGTH('NewsArticles', 'IsApproved') IS NULL ALTER TABLE NewsArticles ADD IsApproved BIT NOT NULL DEFAULT 1;
            IF COL_LENGTH('NewsArticles', 'SubmittedBy') IS NULL ALTER TABLE NewsArticles ADD SubmittedBy NVARCHAR(100) NULL;
            IF COL_LENGTH('Incidents', 'ReporterUsername') IS NULL ALTER TABLE Incidents ADD ReporterUsername NVARCHAR(100) NULL;
            IF OBJECT_ID('NewsReactions', 'U') IS NULL
            CREATE TABLE NewsReactions (
                Id INT IDENTITY(1,1) PRIMARY KEY,
                NewsArticleId INT NOT NULL,
                Username NVARCHAR(100) NOT NULL,
                ReactionType NVARCHAR(20) NOT NULL,
                CreatedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
                CONSTRAINT FK_NewsReactions_NewsArticles FOREIGN KEY (NewsArticleId) REFERENCES NewsArticles(Id) ON DELETE CASCADE
            );
        ");
    }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Error al inicializar la base de datos SQL Server");
    }
}

app.MapHub<ChatHub>("/chatHub").RequireCors("AllowFrontend");
app.MapControllers().RequireCors("AllowFrontend");

if (!string.IsNullOrEmpty(frontendDistPath))
{
    var indexHtmlPath = Path.Combine(frontendDistPath, "index.html");
    app.MapFallback(async ctx =>
    {
        if (ctx.Request.Path.StartsWithSegments("/api") ||
            ctx.Request.Path.StartsWithSegments("/chatHub") ||
            ctx.Request.Path.StartsWithSegments("/swagger"))
        {
            ctx.Response.StatusCode = 404;
            return;
        }
        ctx.Response.ContentType = "text/html; charset=utf-8";
        await ctx.Response.SendFileAsync(indexHtmlPath);
    });
}

app.Run();

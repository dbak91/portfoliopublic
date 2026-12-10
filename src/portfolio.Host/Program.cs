using Microsoft.Extensions.FileProviders;
using System.Text.Json;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var repoRoot = Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, "..", ".."));
var useRepository = File.Exists(Path.Combine(repoRoot, "public-site.json"));
var siteRoot = useRepository ? repoRoot : Path.Combine(app.Environment.ContentRootPath, "site");
var manifestPath = useRepository
    ? Path.Combine(repoRoot, "public-site.json")
    : Path.Combine(app.Environment.ContentRootPath, "public-site.json");
if (!File.Exists(manifestPath) || !Directory.Exists(siteRoot))
    throw new InvalidOperationException("The public site manifest or published site directory is missing.");

using var manifest = JsonDocument.Parse(File.ReadAllText(manifestPath));
var files = manifest.RootElement.GetProperty("files").EnumerateArray()
    .Select(item => item.GetString()!).ToHashSet(StringComparer.OrdinalIgnoreCase);
var directories = manifest.RootElement.GetProperty("directories").EnumerateArray()
    .Select(item => item.GetString()!).ToArray();
var extensions = manifest.RootElement.GetProperty("extensions").EnumerateArray()
    .Select(item => item.GetString()!).ToHashSet(StringComparer.OrdinalIgnoreCase);

// Reuse the Azure headers in the local/published .NET host so both delivery paths agree.
using var hostingConfig = JsonDocument.Parse(File.ReadAllText(Path.Combine(siteRoot, "staticwebapp.config.json")));
var headers = hostingConfig.RootElement.GetProperty("globalHeaders").EnumerateObject()
    .ToDictionary(item => item.Name, item => item.Value.GetString()!);
// Folder routes such as "/projects/Learn2Sign/*" override global headers for that folder, as Azure does.
var folderHeaders = hostingConfig.RootElement.GetProperty("routes").EnumerateArray()
    .Where(route => route.TryGetProperty("headers", out _) && route.GetProperty("route").GetString()!.EndsWith("/*"))
    .Select(route => (
        Folder: route.GetProperty("route").GetString()![..^2],
        Headers: route.GetProperty("headers").EnumerateObject().ToDictionary(item => item.Name, item => item.Value.GetString()!)))
    .ToList();

app.Use(async (context, next) =>
{
    foreach (var header in headers) context.Response.Headers[header.Key] = header.Value;
    foreach (var route in folderHeaders.Where(route => context.Request.Path.StartsWithSegments(route.Folder, StringComparison.OrdinalIgnoreCase)))
        foreach (var header in route.Headers) context.Response.Headers[header.Key] = header.Value;
    if (context.Request.Path.StartsWithSegments("/prototypes") ||
        context.Request.Path.StartsWithSegments("/a-star-cleaning"))
        context.Response.Headers["X-Robots-Tag"] = "noindex, nofollow";

    var path = context.Request.Path.Value?.TrimStart('/') ?? "";
    var parts = path.Split('/', StringSplitOptions.RemoveEmptyEntries);
    var permitted = path.Length == 0 ||
        (!path.Contains('\\') && !path.Contains('%') &&
         parts.All(part => !part.StartsWith('.') && part is not "..") &&
         (files.Contains(path) || directories.Any(directory =>
             (path.Equals(directory, StringComparison.OrdinalIgnoreCase) ||
              path.StartsWith(directory + "/", StringComparison.OrdinalIgnoreCase)) &&
             (Path.GetExtension(path).Length == 0 || extensions.Contains(Path.GetExtension(path))))));
    if (!permitted)
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }

    await next(context);
});

var fileProvider = new PhysicalFileProvider(siteRoot);

app.UseDefaultFiles(new DefaultFilesOptions
{
    FileProvider = fileProvider,
    DefaultFileNames = new List<string> { "index.html" }
});

app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = fileProvider
});

app.Run();

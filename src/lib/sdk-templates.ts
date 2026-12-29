export type SdkLanguage = 'python' | 'csharp' | 'cpp' | 'kotlin';

export interface SdkConfig {
  baseUrl: string;
  appId: string;
  appSecret: string;
  version: string;
  appName: string;
}

export function getSdkSnippet(language: SdkLanguage, config: SdkConfig): string {
  const baseUrl = config.baseUrl.replace(/\/+$/, '');
  const { appId, appSecret, version, appName } = config;

  switch (language) {
    case 'python':
      return `# XandipAuth Python Client SDK — ${appName}
# Install dependency: pip install requests
import platform
import hashlib
import subprocess
import requests

API_BASE = "${baseUrl}/api/v1"
APP_ID = "${appId}"
APP_SECRET = "${appSecret}"
APP_VERSION = "${version}"


def get_device_id() -> str:
    """Read Windows MachineGuid or fallback to a deterministic host hash."""
    if platform.system() == "Windows":
        try:
            import winreg
            key = winreg.OpenKey(
                winreg.HKEY_LOCAL_MACHINE,
                r"SOFTWARE\\Microsoft\\Cryptography",
            )
            guid, _ = winreg.QueryValueEx(key, "MachineGuid")
            winreg.CloseKey(key)
            return str(guid).strip()
        except Exception:
            pass
    elif platform.system() == "Linux":
        try:
            with open("/etc/machine-id", "r", encoding="utf-8") as f:
                return f.read().strip()
        except Exception:
            pass
    elif platform.system() == "Darwin":
        try:
            out = subprocess.check_output(
                ["ioreg", "-rd1", "-c", "IOPlatformExpertDevice"], text=True
            )
            for line in out.splitlines():
                if "IOPlatformUUID" in line:
                    return line.split('"')[-2].strip()
        except Exception:
            pass

    raw = f"{platform.node()}-{platform.machine()}-{platform.processor()}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]


def init_app() -> dict:
    r = requests.post(
        f"{API_BASE}/init",
        json={"app_id": APP_ID, "app_secret": APP_SECRET, "version": APP_VERSION},
        timeout=10,
    )
    return r.json()


def register(username: str, password: str, license_key: str) -> dict:
    r = requests.post(
        f"{API_BASE}/register",
        json={
            "app_id": APP_ID,
            "app_secret": APP_SECRET,
            "username": username,
            "password": password,
            "license_key": license_key,
            "device_id": get_device_id(),
        },
        timeout=10,
    )
    return r.json()


def login(username: str, password: str) -> dict:
    r = requests.post(
        f"{API_BASE}/login",
        json={
            "app_id": APP_ID,
            "app_secret": APP_SECRET,
            "username": username,
            "password": password,
            "device_id": get_device_id(),
        },
        timeout=10,
    )
    return r.json()


def license_login(license_key: str) -> dict:
    r = requests.post(
        f"{API_BASE}/license",
        json={
            "app_id": APP_ID,
            "app_secret": APP_SECRET,
            "license_key": license_key,
            "device_id": get_device_id(),
        },
        timeout=10,
    )
    return r.json()


if __name__ == "__main__":
    status = init_app()
    print("Init:", status)
    if not status.get("success"):
        if status.get("code") == "OUTDATED":
            print("Update required:", status.get("download_url"))
        raise SystemExit(1)

    key = input("Enter license key: ").strip()
    print("License Login:", license_login(key))
`;

    case 'csharp':
      return `// XandipAuth C# (.NET Desktop) Client SDK — ${appName}
// Requires .NET 6+ (or add System.Text.Json & Microsoft.Win32.Registry on .NET Framework)
using System;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Win32;

public class XandipAuthClient
{
    private const string ApiBase = "${baseUrl}/api/v1";
    private const string AppId = "${appId}";
    private const string AppSecret = "${appSecret}";
    private const string AppVersion = "${version}";

    private static readonly HttpClient Http = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };

    public static string GetDeviceId()
    {
        try
        {
            using var key = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)
                .OpenSubKey(@"SOFTWARE\\Microsoft\\Cryptography");
            var guid = key?.GetValue("MachineGuid")?.ToString();
            if (!string.IsNullOrWhiteSpace(guid))
                return guid.Trim();
        }
        catch { /* Fallback below for non-Windows hosts */ }

        return Convert.ToHexString(
            System.Security.Cryptography.SHA256.HashData(
                Encoding.UTF8.GetBytes(Environment.MachineName + "-" + Environment.OSVersion)
            )
        ).Substring(0, 32).ToLowerInvariant();
    }

    private static async Task<JsonDocument> PostAsync(string endpoint, object payload)
    {
        var json = JsonSerializer.Serialize(payload);
        using var content = new StringContent(json, Encoding.UTF8, "application/json");
        using var response = await Http.PostAsync($"{ApiBase}{endpoint}", content);
        var body = await response.Content.ReadAsStringAsync();
        return JsonDocument.Parse(body);
    }

    public static Task<JsonDocument> InitAsync() => PostAsync("/init", new
    {
        app_id = AppId,
        app_secret = AppSecret,
        version = AppVersion
    });

    public static Task<JsonDocument> RegisterAsync(string username, string password, string licenseKey) =>
        PostAsync("/register", new
        {
            app_id = AppId,
            app_secret = AppSecret,
            username,
            password,
            license_key = licenseKey,
            device_id = GetDeviceId()
        });

    public static Task<JsonDocument> LoginAsync(string username, string password) =>
        PostAsync("/login", new
        {
            app_id = AppId,
            app_secret = AppSecret,
            username,
            password,
            device_id = GetDeviceId()
        });

    public static Task<JsonDocument> LicenseLoginAsync(string licenseKey) =>
        PostAsync("/license", new
        {
            app_id = AppId,
            app_secret = AppSecret,
            license_key = licenseKey,
            device_id = GetDeviceId()
        });
}

// Example usage:
// var init = await XandipAuthClient.InitAsync();
// if (init.RootElement.GetProperty("success").GetBoolean()) {
//     var res = await XandipAuthClient.LicenseLoginAsync("YOUR-LICENSE-KEY");
//     Console.WriteLine(res.RootElement.ToString());
// }
`;

    case 'cpp': {
      let host = 'your-domain.com';
      let isHttps = true;
      let pathPrefix = '/api/v1';
      let port = 443;
      try {
        const parsed = new URL(baseUrl);
        host = parsed.hostname;
        isHttps = parsed.protocol === 'https:';
        port = parsed.port ? Number(parsed.port) : isHttps ? 443 : 80;
        pathPrefix = (parsed.pathname === '/' ? '' : parsed.pathname) + '/api/v1';
      } catch {
        // Keep safe defaults
      }

      return `// XandipAuth C++ (Windows WinHTTP) Client — ${appName}
// Link with: winhttp.lib advapi32.lib (MSVC: #pragma comment below)
#include <windows.h>
#include <winhttp.h>
#include <iostream>
#include <string>

#pragma comment(lib, "winhttp.lib")
#pragma comment(lib, "advapi32.lib")

namespace XandipAuth {
    static const std::wstring HOST = L"${host}";
    static const INTERNET_PORT PORT = ${port};
    static const bool USE_HTTPS = ${isHttps ? 'true' : 'false'};
    static const std::wstring BASE_PATH = L"${pathPrefix}";

    static const std::string APP_ID = "${appId}";
    static const std::string APP_SECRET = "${appSecret}";
    static const std::string APP_VERSION = "${version}";

    std::string GetMachineGuid() {
        HKEY hKey;
        if (RegOpenKeyExA(HKEY_LOCAL_MACHINE, "SOFTWARE\\\\Microsoft\\\\Cryptography",
                          0, KEY_READ | KEY_WOW64_64KEY, &hKey) != ERROR_SUCCESS) {
            return "unknown-device";
        }
        char buffer[256] = {};
        DWORD size = sizeof(buffer);
        RegQueryValueExA(hKey, "MachineGuid", nullptr, nullptr, reinterpret_cast<LPBYTE>(buffer), &size);
        RegCloseKey(hKey);
        return std::string(buffer);
    }

    std::string PostJson(const std::wstring& endpoint, const std::string& jsonBody) {
        std::string response;
        HINTERNET hSession = WinHttpOpen(L"XandipAuthCpp/1.0", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                                         WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
        if (!hSession) return "";

        HINTERNET hConnect = WinHttpConnect(hSession, HOST.c_str(), PORT, 0);
        if (!hConnect) { WinHttpCloseHandle(hSession); return ""; }

        DWORD flags = USE_HTTPS ? WINHTTP_FLAG_SECURE : 0;
        std::wstring fullPath = BASE_PATH + endpoint;
        HINTERNET hRequest = WinHttpOpenRequest(hConnect, L"POST", fullPath.c_str(),
                                                nullptr, WINHTTP_NO_REFERER,
                                                WINHTTP_DEFAULT_ACCEPT_TYPES, flags);
        if (hRequest) {
            std::wstring headers = L"Content-Type: application/json\\r\\n";
            BOOL sent = WinHttpSendRequest(
                hRequest, headers.c_str(), static_cast<DWORD>(-1L),
                const_cast<char*>(jsonBody.data()), static_cast<DWORD>(jsonBody.size()),
                static_cast<DWORD>(jsonBody.size()), 0
            );
            if (sent && WinHttpReceiveResponse(hRequest, nullptr)) {
                DWORD available = 0;
                do {
                    WinHttpQueryDataAvailable(hRequest, &available);
                    if (available == 0) break;
                    std::string chunk(available, '\\0');
                    DWORD downloaded = 0;
                    WinHttpReadData(hRequest, &chunk[0], available, &downloaded);
                    chunk.resize(downloaded);
                    response += chunk;
                } while (available > 0);
            }
            WinHttpCloseHandle(hRequest);
        }
        WinHttpCloseHandle(hConnect);
        WinHttpCloseHandle(hSession);
        return response;
    }

    std::string Init() {
        std::string body = R"({"app_id":")" + APP_ID + R"(","app_secret":")" + APP_SECRET +
                           R"(","version":")" + APP_VERSION + R"("})";
        return PostJson(L"/init", body);
    }

    std::string LicenseLogin(const std::string& licenseKey) {
        std::string body = R"({"app_id":")" + APP_ID + R"(","app_secret":")" + APP_SECRET +
                           R"(","license_key":")" + licenseKey +
                           R"(","device_id":")" + GetMachineGuid() + R"("})";
        return PostJson(L"/license", body);
    }
}

int main() {
    std::cout << "Init: " << XandipAuth::Init() << std::endl;
    std::cout << "License: " << XandipAuth::LicenseLogin("YOUR-LICENSE-KEY") << std::endl;
    return 0;
}
`;
    }

    case 'kotlin':
      return `// XandipAuth Android (Kotlin + OkHttp) Client — ${appName}
// Add to build.gradle: implementation("com.squareup.okhttp3:okhttp:4.12.0")
package com.example.auth

import android.annotation.SuppressLint
import android.content.Context
import android.provider.Settings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class XandipAuthClient(private val context: Context) {
    companion object {
        private const val API_BASE = "${baseUrl}/api/v1"
        private const val APP_ID = "${appId}"
        private const val APP_SECRET = "${appSecret}"
        private const val APP_VERSION = "${version}"
    }

    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    @SuppressLint("HardwareIds")
    fun getDeviceId(): String {
        return Settings.Secure.getString(
            context.contentResolver,
            Settings.Secure.ANDROID_ID
        ) ?: "unknown-android-device"
    }

    private suspend fun post(endpoint: String, payload: JSONObject): JSONObject =
        withContext(Dispatchers.IO) {
            val body = payload.toString().toRequestBody(jsonMedia)
            val request = Request.Builder()
                .url("$API_BASE$endpoint")
                .post(body)
                .build()
            client.newCall(request).execute().use { response ->
                val raw = response.body?.string() ?: "{}"
                JSONObject(raw)
            }
        }

    suspend fun init(): JSONObject = post("/init", JSONObject().apply {
        put("app_id", APP_ID)
        put("app_secret", APP_SECRET)
        put("version", APP_VERSION)
    })

    suspend fun register(username: String, password: String, licenseKey: String): JSONObject =
        post("/register", JSONObject().apply {
            put("app_id", APP_ID)
            put("app_secret", APP_SECRET)
            put("username", username)
            put("password", password)
            put("license_key", licenseKey)
            put("device_id", getDeviceId())
        })

    suspend fun login(username: String, password: String): JSONObject =
        post("/login", JSONObject().apply {
            put("app_id", APP_ID)
            put("app_secret", APP_SECRET)
            put("username", username)
            put("password", password)
            put("device_id", getDeviceId())
        })

    suspend fun licenseLogin(licenseKey: String): JSONObject =
        post("/license", JSONObject().apply {
            put("app_id", APP_ID)
            put("app_secret", APP_SECRET)
            put("license_key", licenseKey)
            put("device_id", getDeviceId())
        })
}
`;
  }
}

export type SdkLanguage =
  | 'cpp'
  | 'csharp'
  | 'python'
  | 'kotlin'
  | 'javascript'
  | 'dart'
  | 'curl';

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

      return `// XandipAuth C++ (Windows WinHTTP) Full Client — ${appName}
// Link with: winhttp.lib advapi32.lib
#include <windows.h>
#include <winhttp.h>
#include <iostream>
#include <string>

#pragma comment(lib, "winhttp.lib")
#pragma comment(lib, "advapi32.lib")

class XandipAuthClient {
public:
    std::wstring host = L"${host}";
    INTERNET_PORT port = ${port};
    bool useHttps = ${isHttps ? 'true' : 'false'};
    std::wstring basePath = L"${pathPrefix}";

    std::string appId = "${appId}";
    std::string appSecret = "${appSecret}";
    std::string version = "${version}";
    std::string sessionId;

    static std::string GetMachineGuid() {
        HKEY hKey;
        if (RegOpenKeyExA(HKEY_LOCAL_MACHINE, "SOFTWARE\\\\Microsoft\\\\Cryptography",
                          0, KEY_READ | KEY_WOW64_64KEY, &hKey) != ERROR_SUCCESS) {
            return "unknown-device";
        }
        char buf[256] = {};
        DWORD size = sizeof(buf);
        RegQueryValueExA(hKey, "MachineGuid", nullptr, nullptr, reinterpret_cast<LPBYTE>(buf), &size);
        RegCloseKey(hKey);
        return std::string(buf);
    }

    std::string PostJson(const std::wstring& endpoint, const std::string& body) {
        std::string res;
        HINTERNET hSession = WinHttpOpen(L"XandipAuthCpp/2.0", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                                         WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
        if (!hSession) return res;
        HINTERNET hConnect = WinHttpConnect(hSession, host.c_str(), port, 0);
        if (!hConnect) { WinHttpCloseHandle(hSession); return res; }
        DWORD flags = useHttps ? WINHTTP_FLAG_SECURE : 0;
        HINTERNET hReq = WinHttpOpenRequest(hConnect, L"POST", (basePath + endpoint).c_str(),
                                            nullptr, WINHTTP_NO_REFERER,
                                            WINHTTP_DEFAULT_ACCEPT_TYPES, flags);
        if (hReq) {
            std::wstring headers = L"Content-Type: application/json\\r\\n";
            if (WinHttpSendRequest(hReq, headers.c_str(), -1L,
                                   const_cast<char*>(body.data()), (DWORD)body.size(),
                                   (DWORD)body.size(), 0) &&
                WinHttpReceiveResponse(hReq, nullptr)) {
                DWORD avail = 0;
                do {
                    WinHttpQueryDataAvailable(hReq, &avail);
                    if (!avail) break;
                    std::string chunk(avail, '\\0');
                    DWORD read = 0;
                    WinHttpReadData(hReq, &chunk[0], avail, &read);
                    chunk.resize(read);
                    res += chunk;
                } while (avail > 0);
            }
            WinHttpCloseHandle(hReq);
        }
        WinHttpCloseHandle(hConnect);
        WinHttpCloseHandle(hSession);
        return res;
    }

    std::string Init(const std::string& fileHash = "") {
        return PostJson(L"/init",
            R"({"app_id":")" + appId + R"(","app_secret":")" + appSecret +
            R"(","version":")" + version + R"(","hash":")" + fileHash + R"("})");
    }

    std::string Login(const std::string& user, const std::string& pass) {
        return PostJson(L"/login",
            R"({"app_id":")" + appId + R"(","app_secret":")" + appSecret +
            R"(","sessionid":")" + sessionId + R"(","username":")" + user +
            R"(","password":")" + pass + R"(","device_id":")" + GetMachineGuid() + R"("})");
    }

    std::string Register(const std::string& user, const std::string& pass, const std::string& key) {
        return PostJson(L"/register",
            R"({"app_id":")" + appId + R"(","app_secret":")" + appSecret +
            R"(","sessionid":")" + sessionId + R"(","username":")" + user +
            R"(","password":")" + pass + R"(","license_key":")" + key +
            R"(","device_id":")" + GetMachineGuid() + R"("})");
    }

    std::string License(const std::string& key) {
        return PostJson(L"/license",
            R"({"app_id":")" + appId + R"(","app_secret":")" + appSecret +
            R"(","sessionid":")" + sessionId + R"(","license_key":")" + key +
            R"(","device_id":")" + GetMachineGuid() + R"("})");
    }

    std::string CheckSession() {
        return PostJson(L"/check",
            R"({"app_id":")" + appId + R"(","app_secret":")" + appSecret +
            R"(","sessionid":")" + sessionId + R"("})");
    }

    std::string GetVar(const std::string& varId) {
        return PostJson(L"/var",
            R"({"app_id":")" + appId + R"(","app_secret":")" + appSecret +
            R"(","sessionid":")" + sessionId + R"(","var_id":")" + varId + R"("})");
    }

    std::string Log(const std::string& msg) {
        return PostJson(L"/log",
            R"({"app_id":")" + appId + R"(","app_secret":")" + appSecret +
            R"(","sessionid":")" + sessionId + R"(","message":")" + msg + R"("})");
    }
};

int main() {
    XandipAuthClient auth;
    std::cout << "Init: " << auth.Init() << std::endl;
    // Parse "sessionid" from JSON (e.g. nlohmann/json) and assign auth.sessionId
    std::cout << "License: " << auth.License("YOUR-KEY") << std::endl;
    return 0;
}
`;
    }

    case 'csharp':
      return `// XandipAuth C# (.NET 6+) Full Client — ${appName}
using System;
using System.Net.Http;
using System.Security.Cryptography;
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

    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(12) };
    public string SessionId { get; private set; } = string.Empty;

    public static string GetDeviceId()
    {
        try
        {
            using var key = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64)
                .OpenSubKey(@"SOFTWARE\\Microsoft\\Cryptography");
            var guid = key?.GetValue("MachineGuid")?.ToString();
            if (!string.IsNullOrWhiteSpace(guid)) return guid.Trim();
        }
        catch { /* Cross-platform fallback */ }

        return Convert.ToHexString(
            SHA256.HashData(Encoding.UTF8.GetBytes($"{Environment.MachineName}-{Environment.OSVersion}"))
        )[..32].ToLowerInvariant();
    }

    private async Task<JsonDocument> PostAsync(string endpoint, object payload)
    {
        var content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
        using var response = await _http.PostAsync($"{ApiBase}{endpoint}", content);
        var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        if (doc.RootElement.TryGetProperty("sessionid", out var sid) && sid.ValueKind == JsonValueKind.String)
            SessionId = sid.GetString() ?? SessionId;
        return doc;
    }

    public Task<JsonDocument> InitAsync(string hash = "") => PostAsync("/init", new
    {
        app_id = AppId, app_secret = AppSecret, version = AppVersion, hash
    });

    public Task<JsonDocument> RegisterAsync(string username, string password, string licenseKey) =>
        PostAsync("/register", new
        {
            app_id = AppId, app_secret = AppSecret, sessionid = SessionId,
            username, password, license_key = licenseKey, device_id = GetDeviceId()
        });

    public Task<JsonDocument> LoginAsync(string username, string password) =>
        PostAsync("/login", new
        {
            app_id = AppId, app_secret = AppSecret, sessionid = SessionId,
            username, password, device_id = GetDeviceId()
        });

    public Task<JsonDocument> LicenseAsync(string licenseKey) =>
        PostAsync("/license", new
        {
            app_id = AppId, app_secret = AppSecret, sessionid = SessionId,
            license_key = licenseKey, device_id = GetDeviceId()
        });

    public Task<JsonDocument> CheckAsync() => PostAsync("/check", new
    {
        app_id = AppId, app_secret = AppSecret, sessionid = SessionId
    });

    public Task<JsonDocument> GetAppVarAsync(string varId) => PostAsync("/var", new
    {
        app_id = AppId, app_secret = AppSecret, sessionid = SessionId, var_id = varId
    });

    public Task<JsonDocument> SetUserVarAsync(string name, string value) => PostAsync("/setvar", new
    {
        app_id = AppId, app_secret = AppSecret, sessionid = SessionId, var_name = name, var_value = value
    });

    public Task<JsonDocument> GetUserVarAsync(string name) => PostAsync("/getvar", new
    {
        app_id = AppId, app_secret = AppSecret, sessionid = SessionId, var_name = name
    });

    public Task<JsonDocument> GetFileAsync(string fileId) => PostAsync("/file", new
    {
        app_id = AppId, app_secret = AppSecret, sessionid = SessionId, file_id = fileId
    });

    public Task<JsonDocument> WebhookAsync(string webId, object? paramsObj = null) => PostAsync("/webhook", new
    {
        app_id = AppId, app_secret = AppSecret, sessionid = SessionId, web_id = webId, @params = paramsObj ?? new { }
    });

    public Task<JsonDocument> LogAsync(string message) => PostAsync("/log", new
    {
        app_id = AppId, app_secret = AppSecret, sessionid = SessionId, message
    });
}
`;

    case 'python':
      return `# XandipAuth Python Client SDK — ${appName}
# Install: pip install requests
import hashlib
import platform
import subprocess
import requests


class XandipAuth:
    def __init__(self):
        self.api_base = "${baseUrl}/api/v1"
        self.app_id = "${appId}"
        self.app_secret = "${appSecret}"
        self.version = "${version}"
        self.sessionid = ""

    @staticmethod
    def get_device_id() -> str:
        sys_name = platform.system()
        if sys_name == "Windows":
            try:
                import winreg
                key = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\\Microsoft\\Cryptography")
                guid, _ = winreg.QueryValueEx(key, "MachineGuid")
                winreg.CloseKey(key)
                return str(guid).strip()
            except Exception:
                pass
        elif sys_name == "Linux":
            try:
                return open("/etc/machine-id", "r", encoding="utf-8").read().strip()
            except Exception:
                pass
        elif sys_name == "Darwin":
            try:
                out = subprocess.check_output(["ioreg", "-rd1", "-c", "IOPlatformExpertDevice"], text=True)
                for line in out.splitlines():
                    if "IOPlatformUUID" in line:
                        return line.split('"')[-2].strip()
            except Exception:
                pass
        raw = f"{platform.node()}-{platform.machine()}-{platform.processor()}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]

    def _post(self, endpoint: str, payload: dict) -> dict:
        body = {"app_id": self.app_id, "app_secret": self.app_secret, **payload}
        if self.sessionid and "sessionid" not in body:
            body["sessionid"] = self.sessionid
        res = requests.post(f"{self.api_base}{endpoint}", json=body, timeout=12).json()
        if res.get("sessionid"):
            self.sessionid = res["sessionid"]
        return res

    def init(self, file_hash: str = "") -> dict:
        return self._post("/init", {"version": self.version, "hash": file_hash})

    def register(self, username: str, password: str, license_key: str) -> dict:
        return self._post("/register", {
            "username": username,
            "password": password,
            "license_key": license_key,
            "device_id": self.get_device_id(),
        })

    def login(self, username: str, password: str) -> dict:
        return self._post("/login", {
            "username": username,
            "password": password,
            "device_id": self.get_device_id(),
        })

    def license(self, license_key: str) -> dict:
        return self._post("/license", {
            "license_key": license_key,
            "device_id": self.get_device_id(),
        })

    def check(self) -> dict:
        return self._post("/check", {})

    def var(self, var_id: str) -> dict:
        return self._post("/var", {"var_id": var_id})

    def setvar(self, var_name: str, var_value: str) -> dict:
        return self._post("/setvar", {"var_name": var_name, "var_value": var_value})

    def getvar(self, var_name: str) -> dict:
        return self._post("/getvar", {"var_name": var_name})

    def file(self, file_id: str) -> dict:
        return self._post("/file", {"file_id": file_id})

    def webhook(self, web_id: str, params: dict | None = None) -> dict:
        return self._post("/webhook", {"web_id": web_id, "params": params or {}})

    def log(self, message: str) -> dict:
        return self._post("/log", {"message": message})


if __name__ == "__main__":
    auth = XandipAuth()
    init = auth.init()
    print("Init:", init)
    if init.get("success"):
        key = input("License key: ").strip()
        print("License:", auth.license(key))
`;

    case 'kotlin':
      return `// XandipAuth Android (Kotlin + OkHttp) Client — ${appName}
// Gradle: implementation("com.squareup.okhttp3:okhttp:4.12.0")
package com.xandipauth.sdk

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
    private val apiBase = "${baseUrl}/api/v1"
    private val appId = "${appId}"
    private val appSecret = "${appSecret}"
    private val version = "${version}"
    var sessionId: String = ""
        private set

    private val client = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(12, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    @SuppressLint("HardwareIds")
    fun getDeviceId(): String =
        Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
            ?: "unknown-android-device"

    private suspend fun post(endpoint: String, payload: JSONObject): JSONObject =
        withContext(Dispatchers.IO) {
            payload.put("app_id", appId)
            payload.put("app_secret", appSecret)
            if (sessionId.isNotEmpty() && !payload.has("sessionid")) {
                payload.put("sessionid", sessionId)
            }
            val request = Request.Builder()
                .url("$apiBase$endpoint")
                .post(payload.toString().toRequestBody(jsonMedia))
                .build()
            client.newCall(request).execute().use { res ->
                val json = JSONObject(res.body?.string() ?: "{}")
                if (json.has("sessionid")) sessionId = json.optString("sessionid", sessionId)
                json
            }
        }

    suspend fun init(hash: String = "") = post("/init", JSONObject().apply {
        put("version", version)
        put("hash", hash)
    })

    suspend fun register(username: String, password: String, key: String) =
        post("/register", JSONObject().apply {
            put("username", username)
            put("password", password)
            put("license_key", key)
            put("device_id", getDeviceId())
        })

    suspend fun login(username: String, password: String) =
        post("/login", JSONObject().apply {
            put("username", username)
            put("password", password)
            put("device_id", getDeviceId())
        })

    suspend fun license(key: String) = post("/license", JSONObject().apply {
        put("license_key", key)
        put("device_id", getDeviceId())
    })

    suspend fun check() = post("/check", JSONObject())
    suspend fun getVar(varId: String) = post("/var", JSONObject().put("var_id", varId))
    suspend fun setUserVar(name: String, value: String) =
        post("/setvar", JSONObject().put("var_name", name).put("var_value", value))
    suspend fun getUserVar(name: String) = post("/getvar", JSONObject().put("var_name", name))
    suspend fun getFile(fileId: String) = post("/file", JSONObject().put("file_id", fileId))
    suspend fun log(message: String) = post("/log", JSONObject().put("message", message))
}
`;

    case 'javascript':
      return `// XandipAuth Universal JavaScript / TypeScript Client — ${appName}
export class XandipAuthClient {
  private baseUrl = "${baseUrl}/api/v1";
  private appId = "${appId}";
  private appSecret = "${appSecret}";
  private version = "${version}";
  public sessionId = "";

  private async post(endpoint: string, payload: Record<string, unknown> = {}) {
    const body = {
      app_id: this.appId,
      app_secret: this.appSecret,
      ...(this.sessionId ? { sessionid: this.sessionId } : {}),
      ...payload,
    };
    const res = await fetch(\`\${this.baseUrl}\${endpoint}\`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (data.sessionid) this.sessionId = data.sessionid;
    return data;
  }

  init(hash = "") { return this.post("/init", { version: this.version, hash }); }
  register(username: string, password: string, license_key: string, device_id: string) {
    return this.post("/register", { username, password, license_key, device_id });
  }
  login(username: string, password: string, device_id: string) {
    return this.post("/login", { username, password, device_id });
  }
  license(license_key: string, device_id: string) {
    return this.post("/license", { license_key, device_id });
  }
  check() { return this.post("/check"); }
  getVar(var_id: string) { return this.post("/var", { var_id }); }
  setUserVar(var_name: string, var_value: string) { return this.post("/setvar", { var_name, var_value }); }
  getUserVar(var_name: string) { return this.post("/getvar", { var_name }); }
  getFile(file_id: string) { return this.post("/file", { file_id }); }
  webhook(web_id: string, params: Record<string, unknown> = {}) {
    return this.post("/webhook", { web_id, params });
  }
  log(message: string) { return this.post("/log", { message }); }
}
`;

    case 'dart':
      return `// XandipAuth Flutter / Dart Client — ${appName}
// pubspec.yaml: http: ^1.2.2
import 'dart:convert';
import 'package:http/http.dart' as http;

class XandipAuthClient {
  final String apiBase = '${baseUrl}/api/v1';
  final String appId = '${appId}';
  final String appSecret = '${appSecret}';
  final String version = '${version}';
  String sessionId = '';

  Future<Map<String, dynamic>> _post(String endpoint, [Map<String, dynamic>? payload]) async {
    final body = <String, dynamic>{
      'app_id': appId,
      'app_secret': appSecret,
      if (sessionId.isNotEmpty) 'sessionid': sessionId,
      ...?payload,
    };
    final res = await http.post(
      Uri.parse('$apiBase$endpoint'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode(body),
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (data['sessionid'] is String) sessionId = data['sessionid'] as String;
    return data;
  }

  Future<Map<String, dynamic>> init({String hash = ''}) =>
      _post('/init', {'version': version, 'hash': hash});

  Future<Map<String, dynamic>> register(String username, String password, String key, String deviceId) =>
      _post('/register', {'username': username, 'password': password, 'license_key': key, 'device_id': deviceId});

  Future<Map<String, dynamic>> login(String username, String password, String deviceId) =>
      _post('/login', {'username': username, 'password': password, 'device_id': deviceId});

  Future<Map<String, dynamic>> license(String key, String deviceId) =>
      _post('/license', {'license_key': key, 'device_id': deviceId});

  Future<Map<String, dynamic>> check() => _post('/check');
  Future<Map<String, dynamic>> getVar(String varId) => _post('/var', {'var_id': varId});
  Future<Map<String, dynamic>> setUserVar(String name, String value) =>
      _post('/setvar', {'var_name': name, 'var_value': value});
  Future<Map<String, dynamic>> getUserVar(String name) => _post('/getvar', {'var_name': name});
  Future<Map<String, dynamic>> getFile(String fileId) => _post('/file', {'file_id': fileId});
  Future<Map<String, dynamic>> log(String message) => _post('/log', {'message': message});
}
`;

    case 'curl':
      return `# XandipAuth cURL Examples — ${appName}

# 1. Initialize & create session
curl -X POST "${baseUrl}/api/v1/init" \\
  -H "Content-Type: application/json" \\
  -d '{"app_id":"${appId}","app_secret":"${appSecret}","version":"${version}"}'

# 2. Register with license key
curl -X POST "${baseUrl}/api/v1/register" \\
  -H "Content-Type: application/json" \\
  -d '{"app_id":"${appId}","app_secret":"${appSecret}","sessionid":"SESSION_ID","username":"demo","password":"secret","license_key":"YOUR-KEY","device_id":"HWID-1234"}'

# 3. Login (username + password)
curl -X POST "${baseUrl}/api/v1/login" \\
  -H "Content-Type: application/json" \\
  -d '{"app_id":"${appId}","app_secret":"${appSecret}","sessionid":"SESSION_ID","username":"demo","password":"secret","device_id":"HWID-1234"}'

# 4. Key-only login
curl -X POST "${baseUrl}/api/v1/license" \\
  -H "Content-Type: application/json" \\
  -d '{"app_id":"${appId}","app_secret":"${appSecret}","sessionid":"SESSION_ID","license_key":"YOUR-KEY","device_id":"HWID-1234"}'

# 5. Validate active session
curl -X POST "${baseUrl}/api/v1/check" \\
  -H "Content-Type: application/json" \\
  -d '{"app_id":"${appId}","app_secret":"${appSecret}","sessionid":"SESSION_ID"}'

# 6. Read server app variable
curl -X POST "${baseUrl}/api/v1/var" \\
  -H "Content-Type: application/json" \\
  -d '{"app_id":"${appId}","app_secret":"${appSecret}","sessionid":"SESSION_ID","var_id":"MY_VAR"}'
`;
  }
}

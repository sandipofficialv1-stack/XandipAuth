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

      return `// XandipAuth C++ (Windows WinHTTP + CNG SHA-256 / HMAC) Client — ${appName}
// Link with: winhttp.lib advapi32.lib bcrypt.lib
#include <windows.h>
#include <winhttp.h>
#include <bcrypt.h>
#include <chrono>
#include <cmath>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#pragma comment(lib, "winhttp.lib")
#pragma comment(lib, "advapi32.lib")
#pragma comment(lib, "bcrypt.lib")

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
    std::string exeHash;

    XandipAuthClient() {
        exeHash = GetExeSha256();
    }

    static std::string ToHex(const unsigned char* data, size_t len) {
        std::ostringstream oss;
        for (size_t i = 0; i < len; ++i) {
            oss << std::hex << std::setw(2) << std::setfill('0') << static_cast<int>(data[i]);
        }
        return oss.str();
    }

    static bool ConstantTimeEquals(const std::string& a, const std::string& b) {
        if (a.size() != b.size()) return false;
        unsigned char diff = 0;
        for (size_t i = 0; i < a.size(); ++i) {
            diff |= static_cast<unsigned char>(a[i] ^ b[i]);
        }
        return diff == 0;
    }

    static std::string GetExeSha256() {
        char exePath[MAX_PATH] = {};
        if (!GetModuleFileNameA(nullptr, exePath, MAX_PATH)) return "";
        std::ifstream file(exePath, std::ios::binary);
        if (!file) return "";

        BCRYPT_ALG_HANDLE hAlg = nullptr;
        BCRYPT_HASH_HANDLE hHash = nullptr;
        std::string hex;
        if (BCryptOpenAlgorithmProvider(&hAlg, BCRYPT_SHA256_ALGORITHM, nullptr, 0) == 0) {
            if (BCryptCreateHash(hAlg, &hHash, nullptr, 0, nullptr, 0, 0) == 0) {
                char buffer[8192];
                while (file.good()) {
                    file.read(buffer, sizeof(buffer));
                    std::streamsize n = file.gcount();
                    if (n > 0) {
                        BCryptHashData(hHash, reinterpret_cast<PUCHAR>(buffer), static_cast<ULONG>(n), 0);
                    }
                }
                unsigned char digest[32] = {};
                if (BCryptFinishHash(hHash, digest, sizeof(digest), 0) == 0) {
                    hex = ToHex(digest, sizeof(digest));
                }
                BCryptDestroyHash(hHash);
            }
            BCryptCloseAlgorithmProvider(hAlg, 0);
        }
        return hex;
    }

    static std::string HmacSha256Hex(const std::string& key, const std::string& message) {
        BCRYPT_ALG_HANDLE hAlg = nullptr;
        BCRYPT_HASH_HANDLE hHash = nullptr;
        std::string hex;
        if (BCryptOpenAlgorithmProvider(&hAlg, BCRYPT_SHA256_ALGORITHM, nullptr, BCRYPT_ALG_HANDLE_HMAC_FLAG) == 0) {
            if (BCryptCreateHash(
                    hAlg, &hHash, nullptr, 0,
                    reinterpret_cast<PUCHAR>(const_cast<char*>(key.data())),
                    static_cast<ULONG>(key.size()), 0) == 0) {
                BCryptHashData(
                    hHash,
                    reinterpret_cast<PUCHAR>(const_cast<char*>(message.data())),
                    static_cast<ULONG>(message.size()), 0);
                unsigned char digest[32] = {};
                if (BCryptFinishHash(hHash, digest, sizeof(digest), 0) == 0) {
                    hex = ToHex(digest, sizeof(digest));
                }
                BCryptDestroyHash(hHash);
            }
            BCryptCloseAlgorithmProvider(hAlg, 0);
        }
        return hex;
    }

    // Verify anti-bypass HMAC-SHA256 signature & timestamp freshness (default 5 min window)
    bool VerifyResponseSignature(
        bool success,
        long long timestampMs,
        const std::string& respSessionId,
        const std::string& receivedSignature,
        long long maxSkewMs = 300000
    ) const {
        if (receivedSignature.empty()) return false;
        auto nowMs = std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::system_clock::now().time_since_epoch()).count();
        if (std::llabs(nowMs - timestampMs) > maxSkewMs) return false;

        std::string payload = (success ? "true" : "false")
            + std::string("|") + std::to_string(timestampMs)
            + "|" + respSessionId
            + "|" + appId;
        std::string expected = HmacSha256Hex(appSecret, payload);
        return ConstantTimeEquals(expected, receivedSignature);
    }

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
        HINTERNET hSession = WinHttpOpen(L"XandipAuthCpp/3.0", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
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

    std::string Init(const std::string& customHash = "") {
        std::string h = customHash.empty() ? exeHash : customHash;
        return PostJson(L"/init",
            R"({"app_id":")" + appId + R"(","app_secret":")" + appSecret +
            R"(","version":")" + version + R"(","hash":")" + h + R"("})");
    }

    std::string Login(const std::string& user, const std::string& pass) {
        return PostJson(L"/login",
            R"({"app_id":")" + appId + R"(","app_secret":")" + appSecret +
            R"(","sessionid":")" + sessionId + R"(","username":")" + user +
            R"(","password":")" + pass + R"(","device_id":")" + GetMachineGuid() +
            R"(","hash":")" + exeHash + R"("})");
    }

    std::string Register(const std::string& user, const std::string& pass, const std::string& key) {
        return PostJson(L"/register",
            R"({"app_id":")" + appId + R"(","app_secret":")" + appSecret +
            R"(","sessionid":")" + sessionId + R"(","username":")" + user +
            R"(","password":")" + pass + R"(","license_key":")" + key +
            R"(","device_id":")" + GetMachineGuid() +
            R"(","hash":")" + exeHash + R"("})");
    }

    std::string License(const std::string& key) {
        return PostJson(L"/license",
            R"({"app_id":")" + appId + R"(","app_secret":")" + appSecret +
            R"(","sessionid":")" + sessionId + R"(","license_key":")" + key +
            R"(","device_id":")" + GetMachineGuid() +
            R"(","hash":")" + exeHash + R"("})");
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
    std::cout << "EXE SHA-256: " << auth.exeHash << std::endl;
    std::cout << "Init: " << auth.Init() << std::endl;
    // Parse JSON (e.g. nlohmann/json), call auth.VerifyResponseSignature(success, timestamp, sessionid, signature),
    // and assign auth.sessionId before calling Login/Register/License.
    std::cout << "License: " << auth.License("YOUR-KEY") << std::endl;
    return 0;
}
`;
    }

    case 'csharp':
      return `// XandipAuth C# (.NET 6+) Client with Auto SHA-256 Hash & HMAC Verification — ${appName}
using System;
using System.IO;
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
    private const long MaxClockSkewMs = 300_000; // 5 minutes

    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(12) };
    public string SessionId { get; private set; } = string.Empty;
    public string ExecutableHash { get; } = GetExeSha256();

    public static string GetExeSha256()
    {
        try
        {
            var path = Environment.ProcessPath;
            if (!string.IsNullOrEmpty(path) && File.Exists(path))
            {
                return Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(path))).ToLowerInvariant();
            }
        }
        catch { /* Fallback to empty hash if path unavailable */ }
        return string.Empty;
    }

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

    // Verifies HMAC-SHA256 over "{success}|{timestamp}|{sessionid}|{app_id}" using constant-time compare
    public static bool VerifySignature(JsonElement root)
    {
        if (!root.TryGetProperty("signature", out var sigEl) || sigEl.ValueKind != JsonValueKind.String)
            return false;
        if (!root.TryGetProperty("timestamp", out var tsEl) || !tsEl.TryGetInt64(out var tsMs))
            return false;

        var nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        if (Math.Abs(nowMs - tsMs) > MaxClockSkewMs)
            return false;

        var success = root.TryGetProperty("success", out var okEl) && okEl.ValueKind == JsonValueKind.True
            ? "true"
            : "false";
        var sessionId = root.TryGetProperty("sessionid", out var sidEl) && sidEl.ValueKind == JsonValueKind.String
            ? sidEl.GetString() ?? ""
            : "";

        var payload = $"{success}|{tsMs}|{sessionId}|{AppId}";
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(AppSecret));
        var expectedHex = Convert.ToHexString(hmac.ComputeHash(Encoding.UTF8.GetBytes(payload))).ToLowerInvariant();
        var receivedHex = (sigEl.GetString() ?? "").ToLowerInvariant();

        var expectedBytes = Encoding.UTF8.GetBytes(expectedHex);
        var receivedBytes = Encoding.UTF8.GetBytes(receivedHex);
        return expectedBytes.Length == receivedBytes.Length
            && CryptographicOperations.FixedTimeEquals(expectedBytes, receivedBytes);
    }

    private async Task<JsonDocument> PostAsync(string endpoint, object payload, bool verifyHmac = false)
    {
        var content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
        using var response = await _http.PostAsync($"{ApiBase}{endpoint}", content);
        var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());

        if (verifyHmac && !VerifySignature(doc.RootElement))
            throw new CryptographicException($"HMAC-SHA256 signature verification failed for {endpoint}.");

        if (doc.RootElement.TryGetProperty("sessionid", out var sid) && sid.ValueKind == JsonValueKind.String)
            SessionId = sid.GetString() ?? SessionId;
        return doc;
    }

    public Task<JsonDocument> InitAsync(string? hash = null) => PostAsync("/init", new
    {
        app_id = AppId, app_secret = AppSecret, version = AppVersion, hash = hash ?? ExecutableHash
    }, verifyHmac: true);

    public Task<JsonDocument> RegisterAsync(string username, string password, string licenseKey, string? hash = null) =>
        PostAsync("/register", new
        {
            app_id = AppId, app_secret = AppSecret, sessionid = SessionId,
            username, password, license_key = licenseKey, device_id = GetDeviceId(), hash = hash ?? ExecutableHash
        }, verifyHmac: true);

    public Task<JsonDocument> LoginAsync(string username, string password, string? hash = null) =>
        PostAsync("/login", new
        {
            app_id = AppId, app_secret = AppSecret, sessionid = SessionId,
            username, password, device_id = GetDeviceId(), hash = hash ?? ExecutableHash
        }, verifyHmac: true);

    public Task<JsonDocument> LicenseAsync(string licenseKey, string? hash = null) =>
        PostAsync("/license", new
        {
            app_id = AppId, app_secret = AppSecret, sessionid = SessionId,
            license_key = licenseKey, device_id = GetDeviceId(), hash = hash ?? ExecutableHash
        }, verifyHmac: true);

    public Task<JsonDocument> CheckAsync() => PostAsync("/check", new
    {
        app_id = AppId, app_secret = AppSecret, sessionid = SessionId
    }, verifyHmac: true);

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
      return `# XandipAuth Python SDK with Auto SHA-256 Hash & HMAC-SHA256 Verification — ${appName}
# Install: pip install requests
import hashlib
import hmac
import platform
import subprocess
import sys
import time
import requests


class XandipAuth:
    def __init__(self, max_clock_skew_ms: int = 300_000):
        self.api_base = "${baseUrl}/api/v1"
        self.app_id = "${appId}"
        self.app_secret = "${appSecret}"
        self.version = "${version}"
        self.max_clock_skew_ms = max_clock_skew_ms
        self.sessionid = ""
        self.app_hash = self.get_file_sha256()

    @staticmethod
    def get_file_sha256(path: str | None = None) -> str:
        target = path or (sys.executable if getattr(sys, "frozen", False) else __file__)
        try:
            digest = hashlib.sha256()
            with open(target, "rb") as f:
                for chunk in iter(lambda: f.read(65536), b""):
                    digest.update(chunk)
            return digest.hexdigest().lower()
        except OSError:
            return ""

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

    def verify_signature(self, res: dict) -> bool:
        signature = str(res.get("signature") or "").lower()
        timestamp = res.get("timestamp")
        if not signature or not isinstance(timestamp, (int, float)):
            return False
        now_ms = int(time.time() * 1000)
        if abs(now_ms - int(timestamp)) > self.max_clock_skew_ms:
            return False

        success_str = "true" if res.get("success") else "false"
        session_id = str(res.get("sessionid") or "")
        message = f"{success_str}|{int(timestamp)}|{session_id}|{self.app_id}".encode("utf-8")
        expected = hmac.new(self.app_secret.encode("utf-8"), message, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, signature)

    def _post(self, endpoint: str, payload: dict, verify_hmac: bool = False) -> dict:
        body = {"app_id": self.app_id, "app_secret": self.app_secret, **payload}
        if self.sessionid and "sessionid" not in body:
            body["sessionid"] = self.sessionid
        res = requests.post(f"{self.api_base}{endpoint}", json=body, timeout=12).json()
        if verify_hmac and not self.verify_signature(res):
            raise RuntimeError(f"HMAC-SHA256 signature verification failed for {endpoint}")
        if res.get("sessionid"):
            self.sessionid = res["sessionid"]
        return res

    def init(self, file_hash: str | None = None) -> dict:
        return self._post("/init", {
            "version": self.version,
            "hash": self.app_hash if file_hash is None else file_hash,
        }, verify_hmac=True)

    def register(self, username: str, password: str, license_key: str, file_hash: str | None = None) -> dict:
        return self._post("/register", {
            "username": username,
            "password": password,
            "license_key": license_key,
            "device_id": self.get_device_id(),
            "hash": self.app_hash if file_hash is None else file_hash,
        }, verify_hmac=True)

    def login(self, username: str, password: str, file_hash: str | None = None) -> dict:
        return self._post("/login", {
            "username": username,
            "password": password,
            "device_id": self.get_device_id(),
            "hash": self.app_hash if file_hash is None else file_hash,
        }, verify_hmac=True)

    def license(self, license_key: str, file_hash: str | None = None) -> dict:
        return self._post("/license", {
            "license_key": license_key,
            "device_id": self.get_device_id(),
            "hash": self.app_hash if file_hash is None else file_hash,
        }, verify_hmac=True)

    def check(self) -> dict:
        return self._post("/check", {}, verify_hmac=True)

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
    print("SHA-256:", auth.app_hash)
    init = auth.init()
    print("Init:", init)
    if init.get("success"):
        key = input("License key: ").strip()
        print("License:", auth.license(key))
`;

    case 'kotlin':
      return `// XandipAuth Hardened Android Client (Kotlin + OkHttp + Keystore) — ${appName}
// build.gradle.kts dependencies:
//   implementation("com.squareup.okhttp3:okhttp:4.12.0")
//   implementation("androidx.security:security-crypto:1.1.0-alpha06")
//
// Recommended release buildConfigFields (never commit secrets in public repos):
//   buildConfigField("String", "XANDIP_BASE_URL", "\\"${baseUrl}/api/v1\\"")
//   buildConfigField("String", "XANDIP_APP_ID", "\\"${appId}\\"")
//   buildConfigField("String", "XANDIP_APP_SECRET", "\\"${appSecret}\\"")
//   buildConfigField("String", "XANDIP_VERSION", "\\"${version}\\"")
package com.xandipauth.sdk

import android.annotation.SuppressLint
import android.content.Context
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlin.math.abs

class XandipAuthClient(
    private val context: Context,
    private val apiBase: String = "${baseUrl}/api/v1",
    private val appId: String = "${appId}",
    private val appSecret: String = "${appSecret}",
    private val version: String = "${version}",
    private val useApkFileHash: Boolean = false,
    private val maxClockSkewMs: Long = 120_000L // Strict 2-minute anti-replay window
) {
    init {
        require(apiBase.startsWith("https://")) {
            "XandipAuth requires HTTPS to protect credentials and sessions in transit."
        }
    }

    // Encrypted session storage backed by Android Keystore (AES-256-GCM)
    private val securePrefs: SharedPreferences by lazy {
        val masterKey = MasterKey.Builder(context.applicationContext)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context.applicationContext,
            "xandip_auth_secure_store",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    var sessionId: String
        get() = securePrefs.getString(KEY_SESSION_ID, "") ?: ""
        private set(value) {
            securePrefs.edit().putString(KEY_SESSION_ID, value).apply()
        }

    private val client = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(12, TimeUnit.SECONDS)
        .followRedirects(false)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    fun clearSession() {
        securePrefs.edit().remove(KEY_SESSION_ID).apply()
    }

    @SuppressLint("HardwareIds")
    fun getDeviceId(): String =
        Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
            ?: "unknown-android-device"

    // SHA-256 of the APK signing certificate (PackageManager.GET_SIGNING_CERTIFICATES on API 28+)
    @Suppress("DEPRECATION")
    fun getAppSignatureSha256(): String {
        return try {
            val sigBytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val info = context.packageManager.getPackageInfo(
                    context.packageName,
                    PackageManager.GET_SIGNING_CERTIFICATES
                )
                info.signingInfo?.apkContentsSigners?.firstOrNull()?.toByteArray()
            } else {
                val info = context.packageManager.getPackageInfo(
                    context.packageName,
                    PackageManager.GET_SIGNATURES
                )
                info.signatures?.firstOrNull()?.toByteArray()
            } ?: return ""
            MessageDigest.getInstance("SHA-256").digest(sigBytes)
                .joinToString("") { "%02x".format(it) }
        } catch (_: Exception) {
            ""
        }
    }

    // SHA-256 of the installed APK archive (applicationInfo.sourceDir)
    fun getApkFileSha256(): String {
        return try {
            val apk = File(context.applicationInfo.sourceDir)
            val digest = MessageDigest.getInstance("SHA-256")
            FileInputStream(apk).use { fis ->
                val buf = ByteArray(8192)
                var read: Int
                while (fis.read(buf).also { read = it } != -1) {
                    digest.update(buf, 0, read)
                }
            }
            digest.digest().joinToString("") { "%02x".format(it) }
        } catch (_: Exception) {
            ""
        }
    }

    // Returns the configured integrity hash (approve whichever you choose in XandipAuth Approved Hashes)
    fun getActiveIntegrityHash(): String =
        if (useApkFileHash) getApkFileSha256() else getAppSignatureSha256()

    // Verifies timestamp freshness (<= 2 minutes) and constant-time HMAC-SHA256 over:
    // "\${success}|\${timestamp}|\${sessionid}|\${app_id}"
    fun verifySignature(json: JSONObject): Boolean {
        val received = json.optString("signature", "").lowercase()
        val timestamp = json.optLong("timestamp", -1L)
        if (received.isEmpty() || timestamp <= 0L) return false

        val ageMs = abs(System.currentTimeMillis() - timestamp)
        if (ageMs > maxClockSkewMs) return false

        val success = if (json.optBoolean("success", false)) "true" else "false"
        val sid = json.optString("sessionid", "")
        val payload = "$success|$timestamp|$sid|$appId"

        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(appSecret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        val expected = mac.doFinal(payload.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }

        return MessageDigest.isEqual(
            expected.toByteArray(Charsets.UTF_8),
            received.toByteArray(Charsets.UTF_8)
        )
    }

    private suspend fun post(
        endpoint: String,
        payload: JSONObject,
        verifyHmac: Boolean = false
    ): JSONObject = withContext(Dispatchers.IO) {
        payload.put("app_id", appId)
        payload.put("app_secret", appSecret)
        val currentSession = sessionId
        if (currentSession.isNotEmpty() && !payload.has("sessionid")) {
            payload.put("sessionid", currentSession)
        }
        val request = Request.Builder()
            .url("$apiBase$endpoint")
            .post(payload.toString().toRequestBody(jsonMedia))
            .build()
        client.newCall(request).execute().use { res ->
            val raw = res.body?.string() ?: "{}"
            val json = JSONObject(raw)

            // Reject any tampered, unsigned, or replayed (>2 min) auth response BEFORE granting access
            if (verifyHmac && !verifySignature(json)) {
                clearSession()
                throw SecurityException("Response integrity or replay check failed for $endpoint")
            }

            if (json.optBoolean("success", false)) {
                val newSession = json.optString("sessionid", "")
                if (newSession.isNotEmpty()) {
                    sessionId = newSession
                }
            }
            json
        }
    }

    suspend fun init(hash: String = getActiveIntegrityHash()) = post("/init", JSONObject().apply {
        put("version", version)
        put("hash", hash)
    }, verifyHmac = true)

    suspend fun register(
        username: String,
        password: String,
        key: String,
        hash: String = getActiveIntegrityHash()
    ) = post("/register", JSONObject().apply {
        put("username", username)
        put("password", password)
        put("license_key", key)
        put("device_id", getDeviceId())
        put("hash", hash)
    }, verifyHmac = true)

    suspend fun login(
        username: String,
        password: String,
        hash: String = getActiveIntegrityHash()
    ) = post("/login", JSONObject().apply {
        put("username", username)
        put("password", password)
        put("device_id", getDeviceId())
        put("hash", hash)
    }, verifyHmac = true)

    suspend fun license(
        key: String,
        hash: String = getActiveIntegrityHash()
    ) = post("/license", JSONObject().apply {
        put("license_key", key)
        put("device_id", getDeviceId())
        put("hash", hash)
    }, verifyHmac = true)

    suspend fun check() = post("/check", JSONObject(), verifyHmac = true)
    suspend fun getVar(varId: String) = post("/var", JSONObject().put("var_id", varId))
    suspend fun setUserVar(name: String, value: String) =
        post("/setvar", JSONObject().put("var_name", name).put("var_value", value))
    suspend fun getUserVar(name: String) = post("/getvar", JSONObject().put("var_name", name))
    suspend fun getFile(fileId: String) = post("/file", JSONObject().put("file_id", fileId))
    suspend fun log(message: String) = post("/log", JSONObject().put("message", message))

    companion object {
        private const val KEY_SESSION_ID = "encrypted_session_id"
    }
}
`;

    case 'javascript':
      return `// XandipAuth Universal JavaScript / TypeScript Client — ${appName}
// Auth endpoints (/init, /login, /register, /license, /check) return timestamp + HMAC-SHA256 signature
// signed with app_secret over: \`\${success}|\${timestamp}|\${sessionid}|\${app_id}\`.
export class XandipAuthClient {
  private baseUrl = "${baseUrl}/api/v1";
  private appId = "${appId}";
  private appSecret = "${appSecret}";
  private version = "${version}";
  public sessionId = "";

  private async verifySignature(data: Record<string, unknown>, maxSkewMs = 300_000): Promise<boolean> {
    const signature = typeof data.signature === "string" ? data.signature.toLowerCase() : "";
    const timestamp = typeof data.timestamp === "number" ? data.timestamp : NaN;
    if (!signature || Number.isNaN(timestamp) || Math.abs(Date.now() - timestamp) > maxSkewMs) {
      return false;
    }
    const payload = \`\${Boolean(data.success)}|\${timestamp}|\${String(data.sessionid ?? "")}|\${this.appId}\`;
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(this.appSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const mac = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
    const expected = Array.from(new Uint8Array(mac))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    if (expected.length !== signature.length) return false;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
    return diff === 0;
  }

  private async post(endpoint: string, payload: Record<string, unknown> = {}, verifyHmac = false) {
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
    const data = (await res.json()) as Record<string, unknown>;
    if (verifyHmac && !(await this.verifySignature(data))) {
      throw new Error(\`HMAC-SHA256 signature verification failed for \${endpoint}\`);
    }
    if (typeof data.sessionid === "string") this.sessionId = data.sessionid;
    return data;
  }

  init(hash = "") { return this.post("/init", { version: this.version, hash }, true); }
  register(username: string, password: string, license_key: string, device_id: string, hash = "") {
    return this.post("/register", { username, password, license_key, device_id, hash }, true);
  }
  login(username: string, password: string, device_id: string, hash = "") {
    return this.post("/login", { username, password, device_id, hash }, true);
  }
  license(license_key: string, device_id: string, hash = "") {
    return this.post("/license", { license_key, device_id, hash }, true);
  }
  check() { return this.post("/check", {}, true); }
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
// pubspec.yaml: http: ^1.2.2, crypto: ^3.0.3
import 'dart:convert';
import 'package:crypto/crypto.dart';
import 'package:http/http.dart' as http;

class XandipAuthClient {
  final String apiBase = '${baseUrl}/api/v1';
  final String appId = '${appId}';
  final String appSecret = '${appSecret}';
  final String version = '${version}';
  String sessionId = '';

  bool verifySignature(Map<String, dynamic> data, {int maxSkewMs = 300000}) {
    final received = (data['signature'] ?? '').toString().toLowerCase();
    final ts = data['timestamp'];
    if (received.isEmpty || ts is! num) return false;
    if ((DateTime.now().millisecondsSinceEpoch - ts.toInt()).abs() > maxSkewMs) return false;

    final success = data['success'] == true ? 'true' : 'false';
    final sid = (data['sessionid'] ?? '').toString();
    final payload = '\$success|\${ts.toInt()}|\$sid|\$appId';
    final hmac = Hmac(sha256, utf8.encode(appSecret));
    final expected = hmac.convert(utf8.encode(payload)).toString();
    if (expected.length != received.length) return false;
    var diff = 0;
    for (var i = 0; i < expected.length; i++) {
      diff |= expected.codeUnitAt(i) ^ received.codeUnitAt(i);
    }
    return diff == 0;
  }

  Future<Map<String, dynamic>> _post(
    String endpoint, [
    Map<String, dynamic>? payload,
    bool verifyHmac = false,
  ]) async {
    final body = <String, dynamic>{
      'app_id': appId,
      'app_secret': appSecret,
      if (sessionId.isNotEmpty) 'sessionid': sessionId,
      ...?payload,
    };
    final res = await http.post(
      Uri.parse('\$apiBase\$endpoint'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode(body),
    );
    final data = jsonDecode(res.body) as Map<String, dynamic>;
    if (verifyHmac && !verifySignature(data)) {
      throw Exception('HMAC-SHA256 signature verification failed for \$endpoint');
    }
    if (data['sessionid'] is String) sessionId = data['sessionid'] as String;
    return data;
  }

  Future<Map<String, dynamic>> init({String hash = ''}) =>
      _post('/init', {'version': version, 'hash': hash}, true);

  Future<Map<String, dynamic>> register(
    String username,
    String password,
    String key,
    String deviceId, {
    String hash = '',
  }) =>
      _post('/register', {
        'username': username,
        'password': password,
        'license_key': key,
        'device_id': deviceId,
        'hash': hash,
      }, true);

  Future<Map<String, dynamic>> login(
    String username,
    String password,
    String deviceId, {
    String hash = '',
  }) =>
      _post('/login', {
        'username': username,
        'password': password,
        'device_id': deviceId,
        'hash': hash,
      }, true);

  Future<Map<String, dynamic>> license(String key, String deviceId, {String hash = ''}) =>
      _post('/license', {'license_key': key, 'device_id': deviceId, 'hash': hash}, true);

  Future<Map<String, dynamic>> check() => _post('/check', null, true);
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
# Note: /init, /register, /login, /license, and /check return:
#   "timestamp": <unix_ms>
#   "signature": HMAC-SHA256(app_secret, "\${success}|\${timestamp}|\${sessionid}|\${app_id}")

# 1. Initialize & create session (include "hash" when Hash Check is enabled)
curl -X POST "${baseUrl}/api/v1/init" \\
  -H "Content-Type: application/json" \\
  -d '{"app_id":"${appId}","app_secret":"${appSecret}","version":"${version}","hash":"YOUR_SHA256_OR_MD5"}'

# 2. Register with license key
curl -X POST "${baseUrl}/api/v1/register" \\
  -H "Content-Type: application/json" \\
  -d '{"app_id":"${appId}","app_secret":"${appSecret}","sessionid":"SESSION_ID","username":"demo","password":"secret","license_key":"YOUR-KEY","device_id":"HWID-1234","hash":"YOUR_SHA256_OR_MD5"}'

# 3. Login (username + password)
curl -X POST "${baseUrl}/api/v1/login" \\
  -H "Content-Type: application/json" \\
  -d '{"app_id":"${appId}","app_secret":"${appSecret}","sessionid":"SESSION_ID","username":"demo","password":"secret","device_id":"HWID-1234","hash":"YOUR_SHA256_OR_MD5"}'

# 4. Key-only login
curl -X POST "${baseUrl}/api/v1/license" \\
  -H "Content-Type: application/json" \\
  -d '{"app_id":"${appId}","app_secret":"${appSecret}","sessionid":"SESSION_ID","license_key":"YOUR-KEY","device_id":"HWID-1234","hash":"YOUR_SHA256_OR_MD5"}'

# 5. Validate active session (returns timestamp + HMAC signature)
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

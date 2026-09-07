import { SuratData, Employee, BiayaPegawaiMap, GoogleDriveFile, GoogleDriveSyncState } from "@/types";
import firebaseConfig from "../../firebase-applet-config.json";

export const DEFAULT_GOOGLE_CLIENT_ID =
  ((import.meta as any).env?.VITE_GOOGLE_CLIENT_ID as string) ||
  firebaseConfig.oAuthClientId ||
  "696446164220-k21ublpq2q6f0s448dokgs2ib91ln2fi.apps.googleusercontent.com";

const STORAGE_KEY_CUSTOM_CLIENT_ID = "gdrive_custom_client_id";

export function getActiveGoogleClientId(): string {
  return localStorage.getItem(STORAGE_KEY_CUSTOM_CLIENT_ID) || DEFAULT_GOOGLE_CLIENT_ID;
}

export function setCustomGoogleClientId(clientId: string | null) {
  if (clientId && clientId.trim()) {
    localStorage.setItem(STORAGE_KEY_CUSTOM_CLIENT_ID, clientId.trim());
  } else {
    localStorage.removeItem(STORAGE_KEY_CUSTOM_CLIENT_ID);
  }
  disconnectGoogleDrive();
}

export function getCustomGoogleClientId(): string | null {
  return localStorage.getItem(STORAGE_KEY_CUSTOM_CLIENT_ID);
}

export const DRIVE_FOLDER_NAME = "SPPD Satria - Dokumen Perjalanan Dinas";
const STORAGE_KEY_TOKEN = "gdrive_oauth_token";
const STORAGE_KEY_EXPIRY = "gdrive_token_expires_at";
const STORAGE_KEY_USER = "gdrive_user_email";
const STORAGE_KEY_AUTO_SYNC = "gdrive_auto_sync_enabled";
const STORAGE_KEY_FOLDER_ID = "gdrive_folder_id";

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: {
              access_token?: string;
              error?: string;
              expires_in?: number;
            }) => void;
            error_callback?: (err: any) => void;
          }) => {
            requestAccessToken: (options?: { prompt?: string }) => void;
          };
        };
      };
    };
  }
}

// Helper to ensure GIS script is loaded
export function ensureGISLoaded(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.google?.accounts?.oauth2) {
      return resolve(true);
    }
    const checkInterval = setInterval(() => {
      if (window.google?.accounts?.oauth2) {
        clearInterval(checkInterval);
        resolve(true);
      }
    }, 100);

    // Timeout after 5s
    setTimeout(() => {
      clearInterval(checkInterval);
      resolve(!!window.google?.accounts?.oauth2);
    }, 5000);
  });
}

// Get saved valid access token
export function getSavedAccessToken(): string | null {
  const token = localStorage.getItem(STORAGE_KEY_TOKEN);
  const expiry = localStorage.getItem(STORAGE_KEY_EXPIRY);
  if (!token || !expiry) return null;

  const expiryTime = parseInt(expiry, 10);
  // Give 2 minutes grace period before actual expiry
  if (Date.now() > expiryTime - 120000) {
    localStorage.removeItem(STORAGE_KEY_TOKEN);
    localStorage.removeItem(STORAGE_KEY_EXPIRY);
    return null;
  }
  return token;
}

export function isAutoSyncEnabled(): boolean {
  return localStorage.getItem(STORAGE_KEY_AUTO_SYNC) === "true";
}

export function setAutoSyncEnabled(enabled: boolean) {
  localStorage.setItem(STORAGE_KEY_AUTO_SYNC, enabled ? "true" : "false");
  notifyListeners();
}

export function getSavedUserEmail(): string | null {
  return localStorage.getItem(STORAGE_KEY_USER);
}

export function disconnectGoogleDrive() {
  localStorage.removeItem(STORAGE_KEY_TOKEN);
  localStorage.removeItem(STORAGE_KEY_EXPIRY);
  localStorage.removeItem(STORAGE_KEY_USER);
  localStorage.removeItem(STORAGE_KEY_FOLDER_ID);
  notifyListeners();
}

type SyncListener = (state: GoogleDriveSyncState) => void;
const listeners: Set<SyncListener> = new Set();

export function subscribeGoogleDriveState(listener: SyncListener) {
  listeners.add(listener);
  listener(getCurrentSyncState());

  // Listen for storage changes across tabs or windows
  const handleStorageChange = (e: StorageEvent) => {
    if (
      e.key === STORAGE_KEY_TOKEN ||
      e.key === STORAGE_KEY_EXPIRY ||
      e.key === STORAGE_KEY_USER ||
      e.key === STORAGE_KEY_AUTO_SYNC
    ) {
      notifyListeners();
    }
  };

  // Re-verify and notify on window focus
  const handleFocus = () => {
    notifyListeners();
  };

  window.addEventListener("storage", handleStorageChange);
  window.addEventListener("focus", handleFocus);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorageChange);
    window.removeEventListener("focus", handleFocus);
  };
}

export function notifyListeners() {
  const state = getCurrentSyncState();
  listeners.forEach((fn) => fn(state));
}

let cachedSyncedFiles: GoogleDriveFile[] = [];
let isSyncingNow = false;

export function getCurrentSyncState(): GoogleDriveSyncState {
  const token = getSavedAccessToken();
  return {
    isConnected: !!token,
    userEmail: getSavedUserEmail() || undefined,
    autoSync: isAutoSyncEnabled(),
    isSyncing: isSyncingNow,
    syncedFiles: cachedSyncedFiles,
    lastSyncTime: localStorage.getItem("gdrive_last_sync_time") || undefined,
  };
}

// Trigger Google OAuth GIS token popup
export async function connectGoogleDrive(): Promise<string> {
  const loaded = await ensureGISLoaded();
  if (!loaded || !window.google?.accounts?.oauth2) {
    throw new Error("Pustaka Google Identity Services belum siap. Periksa koneksi internet Anda.");
  }

  return new Promise((resolve, reject) => {
    try {
      const activeClientId = getActiveGoogleClientId();
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: activeClientId,
        scope: "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file",
        callback: async (response) => {
          if (response.error || !response.access_token) {
            return reject(new Error(response.error || "Gagal mendapatkan izin akses Google Drive & Sheets"));
          }

          const token = response.access_token;
          const expiresIn = response.expires_in || 3600;
          const expiryTime = Date.now() + expiresIn * 1000;

          localStorage.setItem(STORAGE_KEY_TOKEN, token);
          localStorage.setItem(STORAGE_KEY_EXPIRY, expiryTime.toString());

          // Immediately broadcast online state to UI before async fetches
          notifyListeners();

          // Fetch user info for UI display
          try {
            const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (userInfoRes.ok) {
              const userInfo = await userInfoRes.json();
              if (userInfo.email) {
                localStorage.setItem(STORAGE_KEY_USER, userInfo.email);
                notifyListeners();
              }
            }
          } catch {
            // Non-blocking
          }

          // Initial listing & folder setup
          try {
            await refreshDriveFilesList();
          } catch {
            // Handled
          }
          notifyListeners();
          resolve(token);
        },
        error_callback: (err) => {
          reject(err);
        },
      });

      client.requestAccessToken({ prompt: "consent" });
    } catch (e) {
      reject(e);
    }
  });
}

// Find or create application folder in Google Drive
export async function getOrCreateAppFolder(token: string): Promise<string> {
  const cachedFolderId = localStorage.getItem(STORAGE_KEY_FOLDER_ID);
  if (cachedFolderId) {
    // Verify folder still exists and not trashed
    try {
      const checkRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${cachedFolderId}?fields=id,trashed`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (checkRes.status === 401) {
        disconnectGoogleDrive();
        throw new Error("Sesi Google Drive telah berakhir. Silakan hubungkan kembali.");
      }
      if (checkRes.ok) {
        const checkData = await checkRes.json();
        if (!checkData.trashed) return cachedFolderId;
      }
    } catch (e: any) {
      if (e?.message?.includes("Sesi Google Drive")) throw e;
      // Cached folder might have been deleted, clear cache and search
      localStorage.removeItem(STORAGE_KEY_FOLDER_ID);
    }
  }

  // Search by name
  try {
    const escapedName = DRIVE_FOLDER_NAME.replace(/'/g, "\\'");
    const query = encodeURIComponent(`mimeType='application/vnd.google-apps.folder' and name='${escapedName}' and trashed=false`);
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (searchRes.status === 401) {
      disconnectGoogleDrive();
      throw new Error("Sesi Google Drive telah berakhir. Silakan hubungkan kembali.");
    }

    if (searchRes.ok) {
      const searchData = await searchRes.json();
      if (searchData.files && searchData.files.length > 0) {
        const folderId = searchData.files[0].id;
        localStorage.setItem(STORAGE_KEY_FOLDER_ID, folderId);
        return folderId;
      }
    }
  } catch (e: any) {
    if (e?.message?.includes("Sesi Google Drive")) throw e;
    console.warn("Pencarian folder Drive gagal, mencoba membuat baru:", e);
  }

  // Create folder
  const createRes = await fetch("https://www.googleapis.com/drive/v3/files?fields=id,name", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
    }),
  });

  if (createRes.status === 401 || createRes.status === 403) {
    disconnectGoogleDrive();
    if (createRes.status === 403) {
      throw new Error("Layanan Google Drive pada proyek ini ditangguhkan (403). Silakan konfigurasi Client ID kustom di Pengaturan Drive.");
    }
    throw new Error("Sesi Google Drive telah berakhir. Silakan hubungkan kembali.");
  }

  if (!createRes.ok) {
    let errorDetail = "";
    try {
      const errJson = await createRes.json();
      errorDetail = errJson.error?.message || JSON.stringify(errJson);
    } catch {
      errorDetail = await createRes.text().catch(() => "");
    }
    console.error("Gagal membuat folder di Google Drive:", createRes.status, errorDetail);
    if (errorDetail.includes("suspended") || errorDetail.includes("Permission denied")) {
      disconnectGoogleDrive();
      throw new Error("Proyek Google OAuth default ditangguhkan oleh Google. Silakan masukkan Client ID kustom di menu Pengaturan Drive.");
    }
    throw new Error(`Gagal membuat folder di Google Drive (${createRes.status}): ${errorDetail || "Izin akses ditolak"}`);
  }

  const createData = await createRes.json();
  if (createData.id) {
    localStorage.setItem(STORAGE_KEY_FOLDER_ID, createData.id);
    return createData.id;
  }
  throw new Error("Gagal mendapatkan ID folder Google Drive yang baru.");
}

// Upload a file (Blob or text string) to Google Drive using multipart upload
export async function uploadFileToDrive(
  token: string,
  params: {
    name: string;
    mimeType: string;
    content: Blob | string;
    description?: string;
  }
): Promise<GoogleDriveFile> {
  let folderId: string | null = null;
  try {
    folderId = await getOrCreateAppFolder(token);
  } catch (err: any) {
    if (err?.message?.includes("Sesi Google Drive")) throw err;
    console.warn("Folder SPPD Satria tidak dapat dibuat, menyimpan ke root Drive:", err);
  }

  // Check if file with exact same name already exists in folder/root to update it or create new
  let existingFileId: string | null = null;
  try {
    const parentQuery = folderId ? `'${folderId}' in parents and ` : "";
    const escapedFileName = params.name.replace(/'/g, "\\'");
    const q = encodeURIComponent(`${parentQuery}name='${escapedFileName}' and trashed=false`);
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (searchRes.status === 401) {
      disconnectGoogleDrive();
      throw new Error("Sesi Google Drive telah berakhir. Silakan hubungkan kembali.");
    }
    if (searchRes.ok) {
      const searchJson = await searchRes.json();
      if (searchJson.files && searchJson.files.length > 0) {
        existingFileId = searchJson.files[0].id;
      }
    }
  } catch (e: any) {
    if (e?.message?.includes("Sesi Google Drive")) throw e;
    console.warn("Pemeriksaan berkas yang ada di Drive gagal:", e);
  }

  const metadata: Record<string, any> = {
    name: params.name,
    mimeType: params.mimeType,
    description: params.description || "Dokumen SPPD Satria",
  };

  if (!existingFileId && folderId) {
    metadata.parents = [folderId];
  }

  const boundary = "-------sppdsatriaboundary" + Date.now();
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelim = `\r\n--${boundary}--`;

  let body: Blob;
  if (params.content instanceof Blob) {
    const metaBlob = new Blob(
      [`${delimiter}Content-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n${delimiter}Content-Type: ${params.mimeType}\r\n\r\n`],
      { type: "text/plain" }
    );
    const endBlob = new Blob([closeDelim], { type: "text/plain" });
    body = new Blob([metaBlob, params.content, endBlob], {
      type: `multipart/related; boundary=${boundary}`,
    });
  } else {
    const multipartBody =
      `${delimiter}Content-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `${delimiter}Content-Type: ${params.mimeType}\r\n\r\n${params.content}\r\n${closeDelim}`;
    body = new Blob([multipartBody], {
      type: `multipart/related; boundary=${boundary}`,
    });
  }

  const endpoint = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart&fields=id,name,mimeType,webViewLink,webContentLink,createdTime,modifiedTime,size`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,webContentLink,createdTime,modifiedTime,size`;

  const method = existingFileId ? "PATCH" : "POST";

  const res = await fetch(endpoint, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (res.status === 401) {
    disconnectGoogleDrive();
    throw new Error("Sesi Google Drive telah berakhir. Silakan hubungkan kembali.");
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Drive Upload Error (${res.status}): ${errText}`);
  }

  const data: GoogleDriveFile = await res.json();
  return data;
}

// List all files in the app's Drive folder or created by app
export async function listDriveFiles(token: string): Promise<GoogleDriveFile[]> {
  try {
    let folderId: string | null = null;
    try {
      folderId = await getOrCreateAppFolder(token);
    } catch (e: any) {
      if (e?.message?.includes("Sesi Google Drive")) throw e;
      console.warn("Folder tidak ditemukan saat mendaftar berkas, menggunakan pencarian nama file:", e);
    }

    const q = folderId
      ? encodeURIComponent(`'${folderId}' in parents and trashed=false`)
      : encodeURIComponent(`(name contains 'SPPD' or name contains 'Surat_Tugas') and trashed=false`);

    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=50&fields=files(id,name,mimeType,webViewLink,webContentLink,createdTime,modifiedTime,size)`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (res.status === 401) {
      disconnectGoogleDrive();
      return [];
    }

    if (!res.ok) {
      return [];
    }

    const data = await res.json();
    return data.files || [];
  } catch (e: any) {
    if (e?.message?.includes("Sesi Google Drive")) {
      disconnectGoogleDrive();
    }
    console.warn("Peringatan saat mendaftar berkas Drive:", e?.message || e);
    return [];
  }
}

// Explicitly test Drive connection and check scopes
export async function testDriveConnection(): Promise<{
  success: boolean;
  userEmail?: string;
  folderId?: string;
  filesCount: number;
  message: string;
}> {
  const token = getSavedAccessToken();
  if (!token) {
    throw new Error("Belum ada token sesi Google Drive yang aktif. Silakan klik 'Hubungkan Drive' terlebih dahulu.");
  }

  // 1. Verify user profile / identity
  let userEmail: string | undefined = getSavedUserEmail() || undefined;
  try {
    const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (userRes.ok) {
      const userData = await userRes.json();
      if (userData.email) {
        userEmail = userData.email;
        localStorage.setItem(STORAGE_KEY_USER, userEmail);
      }
    } else if (userRes.status === 401) {
      disconnectGoogleDrive();
      throw new Error("Sesi token telah kedaluwarsa (401). Silakan hubungkan kembali.");
    }
  } catch (err: any) {
    if (err?.message?.includes("401") || err?.message?.includes("kedaluwarsa")) throw err;
    console.warn("Gagal mengambil user info:", err);
  }

  // 2. Test Drive root / app folder query
  let folderId: string | undefined;
  try {
    folderId = await getOrCreateAppFolder(token);
  } catch (err: any) {
    throw new Error(`Gagal memverifikasi folder Google Drive: ${err.message || err}`);
  }

  // 3. Test listing files in the folder
  const files = await listDriveFiles(token);
  cachedSyncedFiles = files;
  notifyListeners();

  return {
    success: true,
    userEmail,
    folderId,
    filesCount: files.length,
    message: `Koneksi Google Drive berhasil diverifikasi! Folder siap dengan ${files.length} berkas tersinkronisasi.`,
  };
}

// Download content of a JSON file from Drive
export async function downloadDriveFileContent<T = any>(token: string, fileId: string): Promise<T> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    disconnectGoogleDrive();
    throw new Error("Sesi Google Drive telah berakhir. Silakan hubungkan kembali.");
  }
  if (!res.ok) {
    throw new Error(`Gagal mengunduh isi file dari Google Drive (${res.status})`);
  }
  return res.json();
}

// Refresh list of synced files and notify UI
export async function refreshDriveFilesList(): Promise<GoogleDriveFile[]> {
  const token = getSavedAccessToken();
  if (!token) return [];
  const files = await listDriveFiles(token);
  cachedSyncedFiles = files;
  notifyListeners();
  return files;
}

export interface SyncPayload {
  suratData: SuratData;
  selectedEmployees: Employee[];
  biayaMap: BiayaPegawaiMap;
  title?: string;
  pdfBlob?: Blob;
  pdfFileName?: string;
}

// Full sync procedure: Syncs Surat Tugas data (JSON) and optionally PDF file to Google Drive
export async function syncToGoogleDrive(
  payload: SyncPayload
): Promise<{ jsonFile: GoogleDriveFile; pdfFile?: GoogleDriveFile }> {
  let token = getSavedAccessToken();
  if (!token) {
    token = await connectGoogleDrive();
  }

  isSyncingNow = true;
  notifyListeners();

  try {
    const ketuaName = payload.selectedEmployees[0]?.nama || "Pegawai";
    const cleanKetua = ketuaName.replace(/[^a-zA-Z0-9]/g, "_");
    const noSuratClean = (payload.suratData.noSurat || "Draft").replace(/[^a-zA-Z0-9]/g, "_");

    // 1. Sync Structured Data (JSON) for multi-device cross-access and restoring
    const jsonData = {
      version: "2.0",
      app: "SPPD Satria",
      syncedAt: new Date().toISOString(),
      title: payload.title || `Surat Tugas - ${ketuaName}`,
      suratData: payload.suratData,
      selectedEmployees: payload.selectedEmployees,
      biayaMap: payload.biayaMap,
    };

    const jsonFileName = `SPPD_Data_${noSuratClean}_${cleanKetua}.json`;
    const jsonFile = await uploadFileToDrive(token, {
      name: jsonFileName,
      mimeType: "application/json",
      content: JSON.stringify(jsonData, null, 2),
      description: `Data Surat Tugas dan Biaya SPPD Satria untuk ${ketuaName}`,
    });

    // 2. Optionally upload PDF
    let pdfFile: GoogleDriveFile | undefined;
    if (payload.pdfBlob) {
      const pdfName = payload.pdfFileName || `Surat_Tugas_${cleanKetua}_${noSuratClean}.pdf`;
      pdfFile = await uploadFileToDrive(token, {
        name: pdfName,
        mimeType: "application/pdf",
        content: payload.pdfBlob,
        description: `Dokumen Resmi Surat Tugas PDF untuk ${ketuaName}`,
      });
    }

    localStorage.setItem("gdrive_last_sync_time", new Date().toISOString());
    await refreshDriveFilesList();

    return { jsonFile, pdfFile };
  } finally {
    isSyncingNow = false;
    notifyListeners();
  }
}

export interface GooglePickerDocument {
  id: string;
  name: string;
  mimeType: string;
  url: string;
  iconUrl?: string;
  sizeBytes?: number;
  lastEditedUtc?: number;
}

export type PickerPreset = 'all' | 'pdfs' | 'images';

interface GooglePickerCallbackData {
  action: string;
  docs?: Array<{
    id?: string;
    name?: string;
    mimeType?: string;
    url?: string;
    iconUrl?: string;
    sizeBytes?: number;
    lastEditedUtc?: number;
  }>;
}

interface GooglePickerInstance {
  setVisible: (visible: boolean) => void;
}

interface GooglePickerDocsView {
  setIncludeFolders: (include: boolean) => GooglePickerDocsView;
  setSelectFolderEnabled: (enabled: boolean) => GooglePickerDocsView;
  setMimeTypes: (mimeTypes: string) => GooglePickerDocsView;
}

interface GooglePickerBuilder {
  addView: (view: unknown) => GooglePickerBuilder;
  enableFeature: (feature: string) => GooglePickerBuilder;
  setOAuthToken: (token: string) => GooglePickerBuilder;
  setCallback: (cb: (data: GooglePickerCallbackData) => void) => GooglePickerBuilder;
  setOrigin: (origin: string) => GooglePickerBuilder;
  setTitle: (title: string) => GooglePickerBuilder;
  build: () => GooglePickerInstance;
}

interface GooglePickerNamespace {
  PickerBuilder: new () => GooglePickerBuilder;
  DocsView: new (viewId?: string) => GooglePickerDocsView;
  DocsUploadView: new () => unknown;
  ViewId: {
    DOCS: string;
    DOCS_IMAGES: string;
    PDFS: string;
    SPREADSHEETS: string;
  };
  Action: {
    PICKED: string;
    CANCEL: string;
  };
  Feature: {
    MULTISELECT_ENABLED: string;
    NAV_HIDDEN: string;
  };
}

interface GapiWindow extends Window {
  gapi?: {
    load: (
      api: string,
      options:
        | (() => void)
        | {
            callback: () => void;
            onerror?: () => void;
            timeout?: number;
            ontimeout?: () => void;
          }
    ) => void;
  };
  google?: {
    picker?: GooglePickerNamespace;
  };
}

const GAPI_SCRIPT_SRC = 'https://apis.google.com/js/api.js';

let pickerReadyPromise: Promise<GooglePickerNamespace> | null = null;

function loadGooglePickerApi(): Promise<GooglePickerNamespace> {
  const win = window as unknown as GapiWindow;
  if (win.google?.picker) {
    return Promise.resolve(win.google.picker);
  }
  if (pickerReadyPromise) {
    return pickerReadyPromise;
  }

  pickerReadyPromise = new Promise<GooglePickerNamespace>((resolve, reject) => {
    const loadPickerLibrary = () => {
      if (!win.gapi) {
        pickerReadyPromise = null;
        reject(new Error('Google API loader failed to initialize.'));
        return;
      }
      win.gapi.load('picker', {
        callback: () => {
          if (win.google?.picker) {
            resolve(win.google.picker);
          } else {
            pickerReadyPromise = null;
            reject(new Error('Google Picker library could not be loaded.'));
          }
        },
        onerror: () => {
          pickerReadyPromise = null;
          reject(new Error('Failed to load Google Picker script.'));
        },
        timeout: 15000,
        ontimeout: () => {
          pickerReadyPromise = null;
          reject(new Error('Timed out while loading Google Picker.'));
        },
      });
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${GAPI_SCRIPT_SRC}"]`
    );
    if (existingScript) {
      if (win.gapi) {
        loadPickerLibrary();
      } else {
        existingScript.addEventListener('load', loadPickerLibrary, { once: true });
        existingScript.addEventListener(
          'error',
          () => {
            pickerReadyPromise = null;
            reject(new Error('Failed to load Google API script.'));
          },
          { once: true }
        );
      }
      return;
    }

    const script = document.createElement('script');
    script.src = GAPI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = loadPickerLibrary;
    script.onerror = () => {
      pickerReadyPromise = null;
      reject(new Error('Failed to load Google API script. Check your internet connection.'));
    };
    document.head.appendChild(script);
  });

  return pickerReadyPromise;
}

export async function openGoogleDrivePicker(options: {
  accessToken: string;
  preset?: PickerPreset;
  multiSelect?: boolean;
  title?: string;
}): Promise<GooglePickerDocument[]> {
  const { accessToken, preset = 'all', multiSelect = true, title } = options;
  const pickerApi = await loadGooglePickerApi();

  const pickerOrigin =
    window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
      ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
      : window.location.origin;

  return new Promise<GooglePickerDocument[]>((resolve) => {
    const builder = new pickerApi.PickerBuilder()
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin)
      .setCallback((data: GooglePickerCallbackData) => {
        if (data.action === pickerApi.Action.PICKED && Array.isArray(data.docs)) {
          const picked: GooglePickerDocument[] = data.docs
            .filter((d) => Boolean(d.id && d.name))
            .map((d) => ({
              id: String(d.id),
              name: String(d.name),
              mimeType: String(d.mimeType || 'application/octet-stream'),
              url: String(d.url || `https://drive.google.com/file/d/${d.id}/view`),
              iconUrl: d.iconUrl ? String(d.iconUrl) : undefined,
              sizeBytes: typeof d.sizeBytes === 'number' ? d.sizeBytes : undefined,
              lastEditedUtc: typeof d.lastEditedUtc === 'number' ? d.lastEditedUtc : undefined,
            }));
          resolve(picked);
        } else if (data.action === pickerApi.Action.CANCEL) {
          resolve([]);
        }
      });

    if (title) {
      builder.setTitle(title);
    }

    if (multiSelect && pickerApi.Feature?.MULTISELECT_ENABLED) {
      builder.enableFeature(pickerApi.Feature.MULTISELECT_ENABLED);
    }

    if (preset === 'pdfs') {
      const pdfView = new pickerApi.DocsView(pickerApi.ViewId.PDFS).setIncludeFolders(true);
      builder.addView(pdfView);
      builder.addView(pickerApi.ViewId.DOCS);
    } else if (preset === 'images') {
      const imageView = new pickerApi.DocsView(pickerApi.ViewId.DOCS_IMAGES).setIncludeFolders(
        true
      );
      builder.addView(imageView);
      builder.addView(pickerApi.ViewId.DOCS);
    } else {
      const allDocsView = new pickerApi.DocsView(pickerApi.ViewId.DOCS).setIncludeFolders(true);
      builder.addView(allDocsView);
      builder.addView(pickerApi.ViewId.PDFS);
      builder.addView(pickerApi.ViewId.DOCS_IMAGES);
      if (pickerApi.DocsUploadView) {
        builder.addView(new pickerApi.DocsUploadView());
      }
    }

    const picker = builder.build();
    picker.setVisible(true);
  });
}

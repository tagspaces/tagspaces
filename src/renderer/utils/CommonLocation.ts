// import AWS from "aws-sdk";
import AppConfig from '-/AppConfig';
import { locationType } from '@tagspaces/tagspaces-common/misc';
import {
  extractDirectoryName,
  extractFileExtension,
  extractFileName,
  extractTagsAsObjects,
  getBgndFileLocationForDirectory,
  getMetaFileLocationForDir,
  getMetaFileLocationForFile,
  getThumbFileLocationForDirectory,
  getThumbFileLocationForFile,
  normalizePath,
} from '@tagspaces/tagspaces-common/paths';
import { getUuid, loadJSONString } from '@tagspaces/tagspaces-common/utils-io';
//import * as objectStoreAPI from '@tagspaces/tagspaces-common-aws';
import { isResolvedWebViewUrl } from '-/services/capacitor-io-utils';
import { getFulfilledResults, getMimeType } from '-/services/utils-io';
import { TS } from '-/tagspaces.namespace';
import { loadS3MetaFile } from '-/utils/folderLoad';
import type { SubFolderInfo } from '-/utils/folderTree';
import { withMetaDefaults } from '-/utils/storedMeta';
import { getS3HttpIssue } from '-/utils/localNetwork';
import { encodeLocalPathForUrl } from '-/utils/mediaUrl';
import { offlineRejectionIfRemote } from '-/utils/OfflineError';
import { requireSaved } from '-/utils/saveErrors';
import { createUrlCache } from '-/utils/urlCache';
import * as capacitorIO from '-/services/io-capacitor';

/**
 * Shallow-clone `obj` dropping any function-valued properties.
 * Structured cloning (used by Electron's ipcRenderer.invoke) cannot transfer
 * functions — callers must strip them before IPC to avoid
 *   "An object could not be cloned".
 */
function stripFunctions(obj: any): any {
  if (!obj || typeof obj !== 'object') return obj;
  const out: any = {};
  for (const key of Object.keys(obj)) {
    if (typeof obj[key] !== 'function') {
      out[key] = obj[key];
    }
  }
  return out;
}

/**
 * Stands in for the S3 API of a location whose http:// address is not allowed,
 * so that nothing is sent: also for locations saved earlier or imported.
 */
const refusingIO: any = new Proxy(
  {},
  {
    get: () => () =>
      Promise.reject(
        new Error('http:// is not allowed for this address, use https://'),
      ),
  },
);

export class CommonLocation implements TS.Location {
  uuid: string;
  newuuid?: string;
  name: string;
  workSpaceId?: string;
  description?: string;
  type: string; // 0 - local; 1 - S3; 2 - amplify; 3 - webdav
  authType?: string; // none,password,digest,token
  username?: string;
  password?: string;
  paths?: Array<string>; // deprecated
  path?: string;
  children?: Array<any>; // this is for tree -> getDirectoriesTree
  perspective?: string; // id of the perspective
  creationDate?: number;
  lastEditedDate?: number;
  isDefault: boolean;
  isReadOnly?: boolean;
  isNotEditable?: boolean;
  watchForChanges?: boolean;
  disableIndexing?: boolean;
  reloadOnFocus?: boolean;
  disableThumbnailGeneration?: boolean;
  fullTextIndex?: boolean;
  extractLinks?: boolean;
  maxIndexAge?: number;
  maxLoops?: number;
  persistTagsInSidecarFile?: boolean;
  ignorePatternPaths?: Array<string>;
  accessKeyId?: string;
  secretAccessKey?: string;
  sessionToken?: string;
  bucketName?: string;
  encryptionKey?: string;
  region?: string;
  endpointURL?: string;
  autoOpenedFilename?: string;
  ioAPI?: any; //AWS.S3; //common API for IO operations interface
  urlCache = createUrlCache();

  constructor(location: TS.Location) {
    this.uuid = location.uuid;
    this.workSpaceId = location.workSpaceId;
    this.description = location.description;
    this.newuuid = location.newuuid;
    this.name = location.name;
    this.type = location.type; // 0 - local; 1 - S3; 2 - amplify; 3 - webdav
    this.authType = location.authType; // none,password,digest,token
    this.username = location.username;
    this.password = location.password;
    //this.paths = location.paths; // deprecated
    this.path = location.path;
    //children?: Array<any>;
    this.perspective = location.perspective; // id of the perspective
    this.creationDate = location.creationDate
      ? location.creationDate
      : new Date().getTime();
    this.lastEditedDate = new Date().getTime();
    this.isDefault = location.isDefault;
    this.isReadOnly = location.isReadOnly;
    this.isNotEditable = location.isNotEditable;
    this.watchForChanges = location.watchForChanges;
    this.disableIndexing = location.disableIndexing;
    this.reloadOnFocus = location.reloadOnFocus;
    this.disableThumbnailGeneration = location.disableThumbnailGeneration;
    this.fullTextIndex = location.fullTextIndex;
    this.extractLinks = location.extractLinks;
    this.maxIndexAge = location.maxIndexAge;
    this.maxLoops = location.maxLoops;
    this.persistTagsInSidecarFile = location.persistTagsInSidecarFile;
    this.ignorePatternPaths = location.ignorePatternPaths;
    this.autoOpenedFilename = location.autoOpenedFilename;
    if (location.type === locationType.TYPE_CLOUD) {
      this.accessKeyId = (location as TS.S3Location).accessKeyId;
      this.secretAccessKey = (location as TS.S3Location).secretAccessKey;
      this.sessionToken = (location as TS.S3Location).sessionToken;
      this.bucketName = (location as TS.S3Location).bucketName;
      this.encryptionKey = (location as TS.S3Location).encryptionKey; // '12345678901234567890123456789012';
      this.region = (location as TS.S3Location).region;
      this.endpointURL = (location as TS.S3Location).endpointURL;
      this.ioAPI =
        getS3HttpIssue(this.endpointURL) === 'blocked'
          ? refusingIO
          : require('@tagspaces/tagspaces-common-aws3'); //objectStoreAPI.getS3Api(location);
    } else if (location.type === locationType.TYPE_WEBDAV) {
      // TODO impl
    } else if (AppConfig.isCapacitor) {
      this.ioAPI = capacitorIO;
    }
  }

  equal = (location: CommonLocation): boolean => {
    let isEqual =
      this.uuid === location.uuid &&
      this.name === location.name &&
      this.description === location.description &&
      this.type === location.type && // 0 - local  && 1 - S3  && 2 - amplify  && 3 - webdav
      this.authType === location.authType && // none,password,digest,token
      this.username === location.username &&
      this.password === location.password &&
      this.path === location.path &&
      this.perspective === location.perspective &&
      this.creationDate === location.creationDate &&
      //  this.lastEditedDate === location.lastEditedDate  &&
      this.isDefault === location.isDefault &&
      this.isReadOnly === location.isReadOnly &&
      this.isNotEditable === location.isNotEditable &&
      this.watchForChanges === location.watchForChanges &&
      this.disableIndexing === location.disableIndexing &&
      this.disableThumbnailGeneration === location.disableThumbnailGeneration &&
      this.fullTextIndex === location.fullTextIndex &&
      this.maxIndexAge === location.maxIndexAge &&
      this.maxLoops === location.maxLoops &&
      this.persistTagsInSidecarFile === location.persistTagsInSidecarFile &&
      this.ignorePatternPaths === location.ignorePatternPaths &&
      this.autoOpenedFilename === location.autoOpenedFilename;
    if (!isEqual) {
      return false;
    }
    if (location.type === locationType.TYPE_CLOUD) {
      isEqual =
        this.accessKeyId === (location as TS.S3Location).accessKeyId &&
        this.secretAccessKey === (location as TS.S3Location).secretAccessKey &&
        this.sessionToken === (location as TS.S3Location).sessionToken &&
        this.bucketName === (location as TS.S3Location).bucketName &&
        this.encryptionKey === (location as TS.S3Location).encryptionKey &&
        this.region === (location as TS.S3Location).region &&
        this.endpointURL === (location as TS.S3Location).endpointURL;
    }
    return isEqual;
  };

  getPath = (param) => {
    if (typeof param === 'object' && param !== null) {
      return param.path;
    } else if (param) {
      return param;
    }
    return '';
  };
  /**
   * normalize path for URL: always use '/'
   *  – preserves UNC paths (\\HOST\share → //HOST/share)
   */
  normalizeUrl = (url: string) => {
    if (!url) return '';

    // 1) swap out Windows separators for '/'
    const sep = this.getDirSeparator();
    let normalized = sep !== '/' ? url.replaceAll(sep, '/') : url;

    // 2) detect UNC (\\ → //) before collapsing anything
    const isUnc = normalized.startsWith('//');

    // 3) pull off any leading protocol so we don't touch its "://"
    const protocolMatch = normalized.match(/^[a-z]+:\/\//i);
    const protocol = protocolMatch?.[0] || '';
    let rest = protocol ? normalized.slice(protocol.length) : normalized;

    // 4) collapse any run of 2+ slashes into one
    rest = rest.replace(/\/{2,}/g, '/');

    // 5) restore UNC prefix if needed
    if (isUnc) {
      rest = rest.replace(/^\/+/, '//');
    }

    // 6) ensure a leading slash for non‑HTTP URLs on non‑Windows
    if (!protocol && !AppConfig.isWin && !rest.startsWith('/')) {
      rest = '/' + rest;
    }

    // 7) In Electron, local paths without a protocol must use tsfile:// so they
    //    load correctly regardless of the page origin (file:// in prod,
    //    http://localhost in dev). Without this, bare paths like /Users/…
    //    resolve to http://localhost:1212/Users/… in dev and fail.
    //    Windows drive paths (C:/…) need a leading slash: tsfile:///C:/…
    //    UNC paths (\\server\share\…) encode the server as the URL authority:
    //    tsfile://server/share/… — the protocol handler then recovers the UNC
    //    path via fileURLToPath('file://server/share/…') on Windows. Producing
    //    tsfile:////server/… (empty authority + //-prefixed path) breaks that.
    //    `%` and `#` in file/folder names are escaped, otherwise the URL is
    //    malformed (`50%off.jpg`) or truncated at the fragment (`a#b.jpg`).
    //    Use mediaUrlToPath() to get the filesystem path back - never
    //    substring the protocol off by hand.
    if (!protocol && AppConfig.isElectron) {
      rest = encodeLocalPathForUrl(rest);
      if (isUnc) {
        return AppConfig.mediaProtocol + '://' + rest.replace(/^\/+/, '');
      }
      const localRest = rest.startsWith('/') ? rest : '/' + rest;
      return AppConfig.mediaProtocol + '://' + localRest;
    }

    // 8) In Capacitor, native file paths must be converted to WebView-accessible
    //    URLs using Capacitor.convertFileSrc(). This maps file:///... paths to
    //    https://localhost/_capacitor_file_/... (Android) or
    //    capacitor://localhost/_capacitor_file_/... (iOS).
    if (!protocol && AppConfig.isCapacitor) {
      const Capacitor = (window as any).Capacitor;
      if (Capacitor && Capacitor.convertFileSrc) {
        const filePath = rest.startsWith('/') ? rest : '/' + rest;
        return Capacitor.convertFileSrc('file://' + filePath);
      }
    }

    return protocol + rest;
  };

  haveObjectStoreSupport = (): boolean => this.type === locationType.TYPE_CLOUD;

  haveWebDavSupport = (): boolean => this.type === locationType.TYPE_WEBDAV;

  getDirSeparator = (): string => {
    return this.ioAPI ? '/' : AppConfig.dirSeparator;
  };

  getEntryThumbPath = (
    entry: TS.FileSystemEntry,
    dt?: number,
  ): Promise<string | undefined> => {
    if (entry) {
      return this.getThumbPath(this.getThumbEntryPath(entry), dt);
    }
    return Promise.resolve(undefined);
  };

  getThumbEntryPath = (
    entry: TS.FileSystemEntry,
    encoded = false,
  ): string | undefined => {
    if (!entry || !entry.path) {
      return undefined;
    }
    const rawPath = entry.isFile
      ? getThumbFileLocationForFile(entry.path, this.getDirSeparator(), encoded)
      : getThumbFileLocationForDirectory(entry.path, this.getDirSeparator());
    // In Electron, prefix bare paths with tsfile:// so they load correctly from
    // any page origin (file:// in prod, http://localhost in dev).
    // Skip for S3 — those need signed URLs via getURLforPathInt, not tsfile://.
    if (rawPath && AppConfig.isElectron && !this.haveObjectStoreSupport()) {
      // Route through normalizeUrl so UNC paths (\\server\share\…) become
      // tsfile://server/share/… (server as URL authority) — the protocol
      // handler then recovers the UNC path via fileURLToPath on Windows.
      return this.normalizeUrl(rawPath);
    }
    return rawPath;
  };
  /**
   * @param path
   * @param dt
   */
  getFolderThumbPath = (
    path: string,
    dt?: number,
  ): Promise<string | undefined> => {
    if (path) {
      return this.getThumbPath(
        getThumbFileLocationForDirectory(path, this.getDirSeparator()),
        dt,
      );
    }
    return Promise.resolve(undefined);
  };

  /**
   * @param thumbPath
   * @param dt
   * // isLocalFile - force to generate local URL
   * @param expirationInSeconds
   */
  getThumbPath = (
    thumbPath: string,
    dt?: number,
    expirationInSeconds = 900,
  ): Promise<string | undefined> => {
    if (!thumbPath) {
      return Promise.resolve(undefined);
    }

    if (this.haveObjectStoreSupport() || this.haveWebDavSupport()) {
      if (this.isSignedURL(thumbPath)) {
        return Promise.resolve(thumbPath);
      }

      return this.getURLforPathInt(thumbPath, expirationInSeconds);
    }

    // Capacitor: resolve the thumbnail's real native uri (Filesystem.getUri)
    // rather than string-building a file:// URL. The iOS App Documents location
    // stores path "/", so a naive file:///.ts/<name>.jpg points at the device
    // root and the thumb never loads.
    if (AppConfig.isCapacitor) {
      // Idempotency guard. meta.thumbPath is a raw native path for files but an
      // already-resolved WebView URL for folders (getDirMeta pre-resolves it),
      // and callers re-resolve it. Re-converting a converted URL makes
      // resolveCapacitorPath treat it as a *relative* path, yielding
      // file:///…/https:/localhost/_capacitor_file_/… → folder thumbs 404 on
      // mobile. The S3 (isSignedURL) and Electron (normalizeUrl protocol check)
      // branches are already idempotent; Capacitor was the only one that wasn't.
      if (isResolvedWebViewUrl(thumbPath)) {
        return Promise.resolve(thumbPath);
      }
      const ioAPI = require('-/services/io-capacitor');
      if (ioAPI.getNativeFileUrlAsync) {
        return ioAPI
          .getNativeFileUrlAsync(thumbPath)
          .then((u: string) => (u ? u + (dt ? '?' + dt : '') : undefined));
      }
    }

    const normalizedUrl = this.normalizeUrl(thumbPath) + (dt ? '?' + dt : '');
    return Promise.resolve(normalizedUrl);
  };

  isSignedURL = (signedUrl): boolean => {
    try {
      // const query = url.parse(signedUrl, true).query;
      return signedUrl.indexOf('Signature=') !== -1;
    } catch (ex) {}
    return false;
  };

  getFolderBgndPath = (
    path: string,
    dt?: number,
  ): Promise<string | undefined> => {
    if (path !== undefined) {
      return this.getBgndPath(
        getBgndFileLocationForDirectory(path, this.getDirSeparator()),
        dt,
      );
    }
    return Promise.resolve(undefined);
  };

  getBgndPath = (
    bgndPath: string,
    dt?: number,
    expirationInSeconds = 900,
  ): Promise<string | undefined> => {
    if (!bgndPath) {
      return Promise.resolve(undefined);
    }

    if (this.haveObjectStoreSupport() || this.haveWebDavSupport()) {
      if (this.isSignedURL(bgndPath)) {
        return Promise.resolve(bgndPath);
      }

      return this.getURLforPathInt(bgndPath, expirationInSeconds);
    }

    // For local files load as blob URL to bypass browser cache
    return this.getFileContentPromise(bgndPath, 'arraybuffer')
      .then((content) => {
        if (!content) return undefined;
        const blob = new Blob([content as BlobPart], { type: 'image/jpeg' });
        return URL.createObjectURL(blob);
      })
      .catch(() => undefined);
  };

  listDirectoryPromise = (
    param: any,
    mode = ['extractThumbPath'],
    ignorePatterns: Array<string> = [],
    resultsLimit: any = {},
  ): Promise<Array<any>> => {
    const offlineReject = offlineRejectionIfRemote(this, 'list directory');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.ioAPI.listDirectoryPromise(
          {
            path: this.getPath(param),
            bucketName: this.bucketName,
            location: this,
          },
          mode,
          ignorePatterns,
          resultsLimit,
        );
      }
      return this.ioAPI.listDirectoryPromise(
        param,
        mode,
        ignorePatterns,
        resultsLimit,
      );
    } else if (AppConfig.isElectron) {
      // Structured-clone through IPC can't transfer functions. Strip any
      // function-valued entries (e.g. extractPDFcontent injected by the
      // indexer for the non-worker path) to avoid
      //   "An object could not be cloned"
      return window.electronIO.ipcRenderer.invoke(
        'listDirectoryPromise',
        stripFunctions(param),
        mode,
        ignorePatterns,
      );
    }
    return Promise.reject(new Error('listDirectoryPromise not implemented!'));
  };

  /**
   * Checks which folders have subfolders, in the order of the paths. Only for
   * local folders on the desktop: with S3 it would take a request per folder.
   */
  getSubFolderInfos = (
    folderPaths: string[],
  ): Promise<SubFolderInfo[] | undefined> => {
    if (this.ioAPI || !AppConfig.isElectron) {
      return Promise.resolve(undefined);
    }
    return window.electronIO.ipcRenderer.invoke(
      'getSubFolderInfos',
      folderPaths,
    );
  };

  listMetaDirectoryPromise = (param: any): Promise<Array<any>> => {
    const offlineReject = offlineRejectionIfRemote(this, 'list metadata');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.ioAPI.listMetaDirectoryPromise({
          path: this.getPath(param),
          bucketName: this.bucketName,
          location: this,
        });
      }
      return this.ioAPI.listMetaDirectoryPromise(param);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'listMetaDirectoryPromise',
        stripFunctions(param),
      );
    }
    return Promise.reject(
      new Error('listMetaDirectoryPromise not implemented!'),
    );
  };

  checkFileEncryptedPromise = (path: string): Promise<boolean> => {
    const offlineReject = offlineRejectionIfRemote(this, 'check encryption');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport() && this.encryptionKey) {
        return this.ioAPI
          .getPropertiesPromise({
            path,
            bucketName: this.bucketName,
            location: this,
            ...(this.encryptionKey && { encryptionKey: this.encryptionKey }),
          })
          .then(
            (fsEntry: TS.FileSystemEntry) =>
              fsEntry && typeof fsEntry !== 'boolean',
          );
      }
    }
    return Promise.resolve(false);
  };

  getPropertiesPromise = (
    path: string,
    useEncryption: boolean = true,
    extractLinks: boolean = false,
  ): Promise<any> => {
    const offlineReject = offlineRejectionIfRemote(this, 'get properties');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.ioAPI.getPropertiesPromise({
          path,
          bucketName: this.bucketName,
          location: this,
          ...(this.encryptionKey &&
            useEncryption && { encryptionKey: this.encryptionKey }),
        });
      }
      return this.ioAPI.getPropertiesPromise(path);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'getPropertiesPromise',
        path,
        extractLinks,
      );
    }
    return Promise.reject(new Error('getPropertiesPromise: not implemented'));
  };

  checkFileExist = (file: string, useEncryption = true): Promise<boolean> => {
    if (file === undefined) {
      return Promise.resolve(false);
    }
    const offlineReject = offlineRejectionIfRemote(this, 'check file');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.ioAPI.isFileExist({
          path: file,
          bucketName: this.bucketName,
          location: this,
          ...(this.encryptionKey &&
            useEncryption && { encryptionKey: this.encryptionKey }),
        });
      } else if (AppConfig.isNativeMobile) {
        return this.ioAPI.checkFileExist(file);
      }
      return this.ioAPI
        .getPropertiesPromise(file)
        .then((stats) => stats && stats.isFile);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke('checkFileExist', file);
    }
    return Promise.reject(new Error('checkFileExist: not implemented'));
  };

  checkDirExist = (dir: string): Promise<boolean> => {
    const offlineReject = offlineRejectionIfRemote(this, 'check directory');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.ioAPI
          .getPropertiesPromise({
            path: dir,
            bucketName: this.bucketName,
            location: this,
          })
          .then((stats) => stats && !stats.isFile);
      } else if (AppConfig.isNativeMobile) {
        return this.ioAPI.checkDirExist(dir);
      }
      return this.ioAPI
        .getPropertiesPromise(dir)
        .then((stats) => stats && !stats.isFile);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke('checkDirExist', dir);
    }
    return Promise.reject(new Error('checkDirExist: not implemented'));
  };

  delUrlCache = (path: string) => {
    this.urlCache.delete(path);
  };

  /**
   * Must wrap every write to S3: a link signed before it would show the old
   * content from the browser cache.
   */
  withoutOldUrls = <T>(write: Promise<T>, ...paths: string[]): Promise<T> =>
    write.finally(() => paths.forEach(this.delUrlCache));

  /**
   * @param version modification date of the file, if known
   */
  getURLforPathInt = async (
    path: string,
    expirationInSeconds: number = 900,
    version?: number,
  ): Promise<string> =>
    this.urlCache.get(path, expirationInSeconds, version) ??
    this.generateURLforPath(path, expirationInSeconds, version);

  generateURLforPath = async (
    path: string,
    expirationInSeconds: number,
    version?: number,
  ) => {
    const offlineReject = offlineRejectionIfRemote(this, 'sign URL');
    if (offlineReject) return offlineReject;
    let url;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        const param = {
          path,
          bucketName: this.bucketName,
          location: this,
          ...(this.encryptionKey && { encryptionKey: this.encryptionKey }),
        };
        url = await this.ioAPI.getURLforPath(
          param,
          this.urlCache.getSigningSeconds(path, expirationInSeconds),
        );
      } else if (this.haveWebDavSupport()) {
        url = this.ioAPI.getURLforPath(path);
      }
    }
    if (url && expirationInSeconds > 0) {
      this.urlCache.set(path, url, expirationInSeconds, version);
    }
    return url;
  };

  toFsEntry = (
    path: string,
    isFile: boolean,
    tagDelimiter?: string,
  ): TS.FileSystemEntry => {
    const name = isFile
      ? extractFileName(path, this.getDirSeparator())
      : extractDirectoryName(path, this.getDirSeparator());
    let tags = [];
    if (tagDelimiter) {
      tags = extractTagsAsObjects(name, tagDelimiter, this.getDirSeparator());
    }
    let entryPath = path;
    if (!isFile && !path.endsWith(this.getDirSeparator())) {
      entryPath = path + this.getDirSeparator();
    }
    return {
      uuid: getUuid(),
      name,
      isFile,
      locationID: this.uuid,
      ...(isFile && {
        extension: extractFileExtension(path, this.getDirSeparator()),
      }),
      tags,
      size: 0,
      lmdt: new Date().getTime(),
      path: entryPath,
    };
  };

  createDirectoryPromise = (dirPath: string): Promise<any> => {
    if (this.isReadOnly) {
      return Promise.reject(new Error('read only Location'));
    }
    const offlineReject = offlineRejectionIfRemote(this, 'create directory');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.ioAPI.createDirectoryPromise({
          path: dirPath,
          bucketName: this.bucketName,
          location: this,
          ...(this.encryptionKey && { encryptionKey: this.encryptionKey }),
        });
      }
      return this.ioAPI.createDirectoryPromise(dirPath);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'createDirectoryPromise',
        dirPath,
      );
    }
    return Promise.reject(new Error('createDirectoryPromise: not implemented'));
  };

  copyFilePromiseOverwrite = (
    sourceFilePath: string,
    targetFilePath: string,
  ): Promise<any> => {
    if (this.isReadOnly) {
      return Promise.reject(new Error('read only Location'));
    }
    const offlineReject = offlineRejectionIfRemote(this, 'copy file');
    if (offlineReject) {
      return offlineReject;
    }
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.withoutOldUrls(
          this.ioAPI.copyFilePromise(
            {
              path: sourceFilePath,
              bucketName: this.bucketName,
              location: this,
              ...(this.encryptionKey && { encryptionKey: this.encryptionKey }),
            },
            targetFilePath,
          ),
          targetFilePath,
        );
      }
      return this.ioAPI.copyFilePromise(sourceFilePath, targetFilePath);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'copyFilePromiseOverwrite',
        sourceFilePath,
        targetFilePath,
      );
    }
    return Promise.reject(
      new Error('copyFilePromiseOverwrite: not implemented'),
    );
  };

  renameFilePromise = (
    filePath: string,
    newFilePath: string,
    onProgress = undefined,
    force = false,
  ): Promise<any> => {
    if (this.isReadOnly) {
      return Promise.reject(new Error('read only Location'));
    }
    const offlineReject = offlineRejectionIfRemote(this, 'rename file');
    if (offlineReject) {
      return offlineReject;
    }
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.withoutOldUrls(
          this.ioAPI.renameFilePromise(
            {
              path: filePath,
              bucketName: this.bucketName,
              location: this,
              ...(this.encryptionKey && { encryptionKey: this.encryptionKey }),
            },
            newFilePath,
            onProgress,
          ),
          filePath,
          newFilePath,
        );
      }
      return this.ioAPI.renameFilePromise(filePath, newFilePath, onProgress);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'renameFilePromise',
        filePath,
        newFilePath,
        onProgress !== undefined,
        force,
      );
    }
    return Promise.reject(new Error('renameFilePromise: not implemented'));
  };

  renameDirectoryPromise = (
    dirPath: string,
    newDirName: string,
  ): Promise<any> => {
    if (this.isReadOnly) {
      return Promise.reject(new Error('read only Location'));
    }
    const offlineReject = offlineRejectionIfRemote(this, 'rename directory');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.ioAPI.renameDirectoryPromise(
          {
            path: dirPath,
            bucketName: this.bucketName,
            location: this,
            ...(this.encryptionKey && { encryptionKey: this.encryptionKey }),
          },
          newDirName,
        );
      }
      return this.ioAPI.renameDirectoryPromise(dirPath, newDirName);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'renameDirectoryPromise',
        dirPath,
        newDirName,
      );
    }
    return Promise.reject(new Error('renameDirectoryPromise: not implemented'));
  };

  copyDirectoryPromise = (
    param: any,
    newDirPath: string,
    onProgress = undefined,
  ): Promise<any> => {
    if (this.isReadOnly) {
      return Promise.reject(new Error('read only Location'));
    }
    const offlineReject = offlineRejectionIfRemote(this, 'copy directory');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.ioAPI.copyDirectoryPromise(
          {
            ...param,
            bucketName: this.bucketName,
            location: this,
            ...(this.encryptionKey && { encryptionKey: this.encryptionKey }),
          },
          newDirPath,
          onProgress,
        );
      }
      return this.ioAPI.copyDirectoryPromise(param, newDirPath, onProgress);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'copyDirectoryPromise',
        param,
        newDirPath,
        onProgress !== undefined,
      );
    }
    return Promise.reject(new Error('copyDirectoryPromise: not implemented'));
  };

  moveDirectoryPromise = (
    param: any,
    newDirPath: string,
    onProgress = undefined,
  ): Promise<any> => {
    if (this.isReadOnly) {
      return Promise.reject(new Error('read only Location'));
    }
    const offlineReject = offlineRejectionIfRemote(this, 'move directory');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.ioAPI.moveDirectoryPromise(
          {
            ...param,
            bucketName: this.bucketName,
            location: this,
            ...(this.encryptionKey && { encryptionKey: this.encryptionKey }),
          },
          newDirPath,
          onProgress,
        );
      }
      return this.ioAPI.moveDirectoryPromise(param, newDirPath, onProgress);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'moveDirectoryPromise',
        param,
        newDirPath,
        onProgress !== undefined,
      );
    }
    return Promise.reject(new Error('moveDirectoryPromise: not implemented'));
  };

  saveFilePromise = (
    param: any,
    content: any,
    overwrite: boolean,
  ): Promise<any> => {
    if (this.isReadOnly) {
      return Promise.reject(new Error('read only Location'));
    }
    const offlineReject = offlineRejectionIfRemote(this, 'save file');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return requireSaved(
          this.ioAPI.saveFilePromise(
            {
              ...param,
              bucketName: this.bucketName,
              location: this,
              ...(this.encryptionKey && { encryptionKey: this.encryptionKey }),
            },
            content,
            overwrite,
          ),
          param.path,
        );
      }
      return this.ioAPI.saveFilePromise(param, content, overwrite);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'saveFilePromise',
        param,
        content,
        overwrite,
      );
    }
    return Promise.reject(new Error('saveFilePromise: not implemented'));
  };

  saveTextFilePromise = (
    param: any,
    content: string,
    overwrite: boolean,
  ): Promise<any> => {
    if (this.isReadOnly) {
      return Promise.reject(new Error('read only Location'));
    }
    const offlineReject = offlineRejectionIfRemote(this, 'save file');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return requireSaved(
          this.ioAPI.saveTextFilePromise(
            {
              ...param,
              bucketName: this.bucketName,
              location: this,
              ...(this.encryptionKey && { encryptionKey: this.encryptionKey }),
            },
            content,
            overwrite,
          ),
          param.path,
        );
      }
      return this.ioAPI.saveTextFilePromise(param, content, overwrite);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'saveTextFilePromise',
        stripFunctions(param),
        content,
        overwrite,
      );
    }
    return Promise.reject(new Error('saveTextFilePromise: not implemented'));
  };

  saveBinaryFilePromise = (
    param: any,
    content: any,
    overwrite: boolean,
    onUploadProgress?: (
      progress: any, // ManagedUpload.Progress,
      response: any, // AWS.Response<AWS.S3.PutObjectOutput, AWS.AWSError>
    ) => void,
  ): Promise<TS.FileSystemEntry> => {
    if (this.isReadOnly) {
      return Promise.reject(new Error('read only Location'));
    }
    const offlineReject = offlineRejectionIfRemote(this, 'save file');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.withoutOldUrls(
          this.ioAPI.saveBinaryFilePromise(
            {
              ...param,
              bucketName: this.bucketName,
              location: this,
              ...(this.encryptionKey && { encryptionKey: this.encryptionKey }),
            },
            content,
            overwrite,
            onUploadProgress,
          ),
          param.path,
        );
      } else if (AppConfig.isNativeMobile) {
        return this.ioAPI
          .saveBinaryFilePromise(param, content, overwrite)
          .then((succeeded) => {
            if (succeeded && onUploadProgress) {
              onUploadProgress(
                { key: param.path, loaded: 1, total: 1 },
                undefined,
              );
            }
            return succeeded;
          });
      }
      return this.ioAPI.saveBinaryFilePromise(
        param,
        content,
        overwrite,
        onUploadProgress,
      );
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'saveBinaryFilePromise',
        param,
        content,
        overwrite,
        !!onUploadProgress,
      );
    }
    return Promise.reject(new Error('saveBinaryFilePromise: not implemented'));
  };

  deleteFilePromise = (path: string, useTrash?: boolean): Promise<any> => {
    if (this.isReadOnly) {
      return Promise.reject(new Error('read only Location'));
    }
    const offlineReject = offlineRejectionIfRemote(this, 'delete file');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.withoutOldUrls(
          this.ioAPI.deleteFilePromise({
            path,
            bucketName: this.bucketName,
            location: this,
          }),
          path,
        );
      }
      return this.ioAPI.deleteFilePromise(path);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'deleteFilePromise',
        path,
        useTrash,
      );
    }
    return Promise.reject(new Error('deleteFilePromise: not implemented'));
  };

  deleteDirectoryPromise = (path: string, useTrash?: boolean): Promise<any> => {
    if (this.isReadOnly) {
      return Promise.reject(new Error('read only Location'));
    }
    const offlineReject = offlineRejectionIfRemote(this, 'delete directory');
    if (offlineReject) return offlineReject;
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.ioAPI.deleteDirectoryPromise({
          path,
          bucketName: this.bucketName,
          location: this,
        });
      }
      return this.ioAPI.deleteDirectoryPromise(path);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'deleteDirectoryPromise',
        path,
        useTrash,
      );
    }
    return Promise.reject(new Error('deleteDirectoryPromise: not implemented'));
  };

  shareFiles = (files: Array<string>): void => {
    if (AppConfig.isCapacitor) {
      capacitorIO.shareFiles(files);
    } else {
      console.log('shareFiles is implemented in Capacitor only.');
    }
  };

  /*getLocalFileContentPromise = (
    filePath: string,
    type?: string,
  ): Promise<any> => {
    return window.electronIO.ipcRenderer.invoke(
      'getFileContentPromise',
      filePath,
      type,
    );
  };*/

  loadTextFilePromise = (
    param: any,
    isPreview?: boolean,
    useEncryption: boolean = true,
  ): Promise<string> => {
    const offlineReject = offlineRejectionIfRemote(this, 'load file');
    if (offlineReject) return offlineReject;
    // not decoded: `%20` in a path is part of the file name
    const filePath = this.getPath(param);
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.ioAPI
          .loadTextFilePromise(
            {
              path: filePath,
              bucketName: this.bucketName,
              location: this,
              ...(this.encryptionKey &&
                useEncryption && { encryptionKey: this.encryptionKey }),
            },
            isPreview,
          )
          .then((txtContent) => {
            if (this.encryptionKey && txtContent === undefined) {
              //handle wrong encryption
              return this.ioAPI.loadTextFilePromise(
                {
                  path: filePath,
                  bucketName: this.bucketName,
                  location: this,
                  ...(this.encryptionKey &&
                    !useEncryption && { encryptionKey: this.encryptionKey }),
                },
                isPreview,
              );
            }
            return txtContent;
          });
      }
      return this.ioAPI.loadTextFilePromise(filePath, isPreview);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'loadTextFilePromise',
        filePath,
        isPreview,
      );
    }
    return Promise.reject(new Error('loadTextFilePromise: not implemented'));
  };

  getFileContentPromise = (
    param: any,
    type?: string,
    useEncryption: boolean = true,
  ): Promise<any> => {
    const offlineReject = offlineRejectionIfRemote(this, 'load file content');
    if (offlineReject) return offlineReject;
    const filePath = this.getPath(param);
    if (this.ioAPI) {
      if (this.haveObjectStoreSupport()) {
        return this.ioAPI.getFileContentPromise(
          {
            path: filePath,
            bucketName: this.bucketName,
            location: this,
            ...(this.encryptionKey &&
              useEncryption && { encryptionKey: this.encryptionKey }),
          },
          type,
        );
      }
      return this.ioAPI.getFileContentPromise(filePath, type);
    } else if (AppConfig.isElectron) {
      return window.electronIO.ipcRenderer.invoke(
        'getFileContentPromise',
        filePath,
        type,
      );
    }
    return Promise.reject(new Error('getFileContentPromise: not implemented'));
  };

  createDirectoryIndexInWorker = (
    directoryPath: string,
    extractText: boolean,
    extractLinks: boolean,
    ignorePatterns: Array<string>,
    requestId: string,
    forceFullReindex: boolean = false,
    extendedExtraction: boolean = false,
  ): Promise<any> => {
    /*if (this.isReadOnly) {
      return Promise.reject(new Error('read only Location'));
    }*/
    if (
      AppConfig.isElectron &&
      !this.haveObjectStoreSupport() &&
      !this.haveWebDavSupport()
    ) {
      const payload = JSON.stringify({
        directoryPath,
        extractText,
        extractLinks,
        ignorePatterns,
        forceFullReindex,
        extendedExtraction,
      });
      return window.electronIO.ipcRenderer.invoke(
        'postRequest',
        payload,
        '/indexer',
        requestId,
      );
    }
    return Promise.reject(
      new Error('createDirectoryIndexInWorker not Electron!'),
    );
  };

  /**
   * Loads tsm.json of a folder. Undefined if there is none; rejects on S3 if
   * the file cannot be read, so that "none" and "unknown" are not mixed up.
   */
  loadDirMetaFile = async (
    dirPath: string,
  ): Promise<TS.FileSystemEntryMeta | undefined> => {
    const path = getMetaFileLocationForDir(dirPath, this.getDirSeparator());
    if (!this.haveObjectStoreSupport()) {
      const exist = await this.checkFileExist(path);
      return exist ? this.loadJSONFile(path) : undefined;
    }
    const offlineReject = offlineRejectionIfRemote(this, 'load file');
    if (offlineReject) return offlineReject;
    const content = await loadS3MetaFile(
      this.ioAPI,
      { path, bucketName: this.bucketName, location: this },
      this.encryptionKey,
    );
    return content
      ? (loadJSONString(content) as TS.FileSystemEntryMeta)
      : undefined;
  };

  loadJSONFile = (
    filePath: string,
    useEncryption: boolean = true,
  ): Promise<TS.FileSystemEntryMeta> => {
    return this.loadTextFilePromise(filePath, undefined, useEncryption)
      .then(
        (jsonContent) => loadJSONString(jsonContent) as TS.FileSystemEntryMeta,
      )
      .catch((e) => {
        console.log('cannot load json:' + filePath, e);
        return undefined;
      });
  };

  checkFilesExistPromise = (
    paths: string[],
    targetPath: string,
  ): Promise<Array<string>> => {
    const promises: TS.FileExistenceCheck[] = paths.map((path) => {
      const targetFile =
        normalizePath(targetPath) +
        this.getDirSeparator() +
        extractFileName(path, this.getDirSeparator());
      return { promise: this.checkFileExist(targetFile), path };
    });
    const progressPromises: Array<Promise<string>> = promises.map(
      ({ promise, path }) =>
        promise
          .then((exists) => (exists ? path : ''))
          .catch((err) => {
            console.log(`Promise ${path} error:`, err);
            return '';
          }),
    );

    return Promise.allSettled(progressPromises).then((results) => {
      return getFulfilledResults(results).filter((r) => r);
    });
  };

  checkDirsExistPromise = (
    paths: string[],
    targetPath: string,
  ): Promise<Array<string>> => {
    const promises: TS.FileExistenceCheck[] = paths.map((path) => {
      const targetDir =
        normalizePath(targetPath) +
        this.getDirSeparator() +
        extractDirectoryName(path, this.getDirSeparator());
      return { promise: this.checkDirExist(targetDir), path };
    });
    const progressPromises: Array<Promise<string>> = promises.map(
      ({ promise, path }) =>
        promise
          .then((exists) => (exists ? path : ''))
          .catch((err) => {
            console.log(`Promise ${path} error:`, err);
            return '';
          }),
    );

    return Promise.allSettled(progressPromises).then((results) => {
      return getFulfilledResults(results).filter((r) => r);
    });
  };
  /**
   * Only for showing metadata: a failed read looks like missing metadata. Use
   * loadEntryMeta (storedMeta.ts) if the metadata is changed and saved again.
   * if you have entryProperties.isFile prefer to use loadFileMetaDataPromise/loadDirMetaDataPromise
   * @param path
   * @param fullDescription
   */
  loadMetaDataPromise = (path: string): Promise<TS.FileSystemEntryMeta> => {
    return this.getPropertiesPromise(path).then((entryProperties) => {
      if (entryProperties) {
        if (entryProperties.isFile) {
          return this.loadFileMetaDataPromise(path);
        }
        return this.loadDirMetaDataPromise(path);
      }
      throw new Error('loadMetaDataPromise not exist ' + path);
    });
  };

  loadFileMetaDataPromise = (
    path: string,
    //fullDescription = true,
  ): Promise<TS.FileSystemEntryMeta> => {
    const metaFilePath = getMetaFileLocationForFile(
      path,
      this.getDirSeparator(),
    );
    return this.loadJSONFile(metaFilePath).then((metaData) => {
      if (!metaData) {
        throw new Error(
          'loadFileMetaDataPromise ' + metaFilePath + ' not exist',
        );
      }
      return withMetaDefaults(metaData, true);
    });
  };

  loadDirMetaDataPromise = (
    path: string,
    //fullDescription = false,
  ): Promise<TS.FileSystemEntryMeta> => {
    const metaDirPath = getMetaFileLocationForDir(path, this.getDirSeparator());
    return this.loadJSONFile(metaDirPath).then((metaData) => {
      if (!metaData) {
        throw new Error('loadDirMetaDataPromise ' + metaDirPath + ' not exist');
      }
      return withMetaDefaults(metaData, false);
    });
  };

  openFile = (file: TS.FileSystemEntry): void => {
    if (AppConfig.isNativeMobile) {
      this.ioAPI.openFile(file.path, getMimeType(file.extension));
    }
  };
}

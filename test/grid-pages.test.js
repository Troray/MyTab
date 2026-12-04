// Mock storage for Node test environment
const mockStorage = new Map();
globalThis.localStorage = {
  getItem: (key) => mockStorage.get(key) ?? null,
  setItem: (key, val) => mockStorage.set(key, String(val)),
  removeItem: (key) => mockStorage.delete(key),
  clear: () => mockStorage.clear(),
};

globalThis.chrome = {
  runtime: { id: 'mytab-test-extension' },
  storage: {
    local: {
      get: async (keys) => {
        if (typeof keys === 'string') {
          return { [keys]: mockStorage.get(keys) ? JSON.parse(mockStorage.get(keys)) : undefined };
        }
        const res = {};
        for (const k of (Array.isArray(keys) ? keys : Object.keys(keys))) {
          if (mockStorage.has(k)) {
            res[k] = JSON.parse(mockStorage.get(k));
          }
        }
        return res;
      },
      set: async (obj) => {
        for (const [k, v] of Object.entries(obj)) {
          mockStorage.set(k, JSON.stringify(v));
        }
      },
    },
  },
};

import test from 'node:test';
import assert from 'node:assert/strict';

const {
  DEFAULT_GRID_PAGES,
  saveGridPages,
  saveActiveGridPageId,
  deleteGridPage,
  moveCategoryToGridPage,
  moveSiteToGridPage,
  getProfileData,
  savePageLocked,
  STORAGE_KEYS,
  saveWebdavConfig,
  saveGitConfig,
  saveProfileSyncSettings,
  saveActiveCategory,
  savePageCategoryMap,
  saveCategories,
  saveSites,
  loadAppState,
  exportAllData,
  importData,
} = await import('../src/services/storage.ts');
const { buildBackupExportOptions } = await import('../src/utils/backupExport.ts');

const {
  buildSyncPayload,
  applyRemotePayload,
  mergeSites,
  mergeGridPages,
} = await import('../src/services/syncController.ts');

test('Grid Pages: DEFAULT_GRID_PAGES provides clean initial desktop page', () => {
  assert.equal(Array.isArray(DEFAULT_GRID_PAGES), true);
  assert.equal(DEFAULT_GRID_PAGES.length, 1);
  assert.equal(DEFAULT_GRID_PAGES[0].id, 'page-1');
  assert.equal(DEFAULT_GRID_PAGES[0].name, '桌面 1');
});

test('Grid Pages: saveGridPages persists multiple pages to profile', async () => {
  mockStorage.clear();
  const pages = [
    { id: 'page-1', name: '工作台', sortOrder: 0 },
    { id: 'page-2', name: '娱乐', sortOrder: 1 },
    { id: 'page-3', name: '常用工具', sortOrder: 2 },
  ];

  await saveGridPages(pages, 'normal');
  const profile = await getProfileData('normal');

  assert.equal(profile.gridPages?.length, 3);
  assert.equal(profile.gridPages?.[0].name, '工作台');
  assert.equal(profile.gridPages?.[1].name, '娱乐');
  assert.equal(profile.gridPages?.[2].name, '常用工具');
});

test('Grid Pages: deleteGridPage migrates assigned sites to remaining first page', async () => {
  mockStorage.clear();
  const pages = [
    { id: 'page-1', name: '桌面 1', sortOrder: 0 },
    { id: 'page-2', name: '桌面 2', sortOrder: 1 },
  ];
  await saveGridPages(pages, 'normal');

  const sites = [
    { id: 's1', title: 'Site 1', url: 'https://site1.com', categoryId: 'c1', sortOrder: 0, createdAt: 1, updatedAt: 1, pageId: 'page-1' },
    { id: 's2', title: 'Site 2', url: 'https://site2.com', categoryId: 'c1', sortOrder: 1, createdAt: 1, updatedAt: 1, pageId: 'page-2' },
    { id: 's3', title: 'Site 3', url: 'https://site3.com', categoryId: 'c2', sortOrder: 2, createdAt: 1, updatedAt: 1, pageId: 'page-2' },
  ];
  await saveSites(sites, 'normal');

  // Delete page-2
  await deleteGridPage('page-2', 'normal');
  const profile = await getProfileData('normal');

  // Verify page-2 is removed
  assert.equal(profile.gridPages?.length, 1);
  assert.equal(profile.gridPages?.[0].id, 'page-1');

  // Verify sites originally on page-2 are reassigned to page-1 without data loss
  const s2 = profile.sites.find((s) => s.id === 's2');
  const s3 = profile.sites.find((s) => s.id === 's3');
  assert.equal(s2?.pageId, 'page-1');
  assert.equal(s3?.pageId, 'page-1');
  assert.equal(profile.sites.length, 3);
});

test('Grid Pages: moveCategoryToGridPage migrates category and its sites to target desktop page', async () => {
  mockStorage.clear();
  const categories = [
    { id: 'cat-work', name: '工作', sortOrder: 0, pageId: 'page-1' },
    { id: 'cat-life', name: '生活', sortOrder: 1, pageId: 'page-1' },
  ];
  await saveCategories(categories, 'normal');

  const sites = [
    { id: 's1', title: 'Work 1', url: 'https://w1.com', categoryId: 'cat-work', sortOrder: 0, createdAt: 1, updatedAt: 1, pageId: 'page-1' },
    { id: 's2', title: 'Work 2', url: 'https://w2.com', categoryId: 'cat-work', sortOrder: 1, createdAt: 1, updatedAt: 1, pageId: 'page-1' },
    { id: 's3', title: 'Life 1', url: 'https://l1.com', categoryId: 'cat-life', sortOrder: 2, createdAt: 1, updatedAt: 1, pageId: 'page-1' },
  ];
  await saveSites(sites, 'normal');

  // Move 'cat-work' to 'page-2'
  await moveCategoryToGridPage('cat-work', 'page-2', 'normal');
  const profile = await getProfileData('normal');

  // Category pageId updated
  const movedCat = profile.categories.find((c) => c.id === 'cat-work');
  assert.equal(movedCat?.pageId, 'page-2');

  // Sites in cat-work migrated to page-2
  const s1 = profile.sites.find((s) => s.id === 's1');
  const s2 = profile.sites.find((s) => s.id === 's2');
  const s3 = profile.sites.find((s) => s.id === 's3');
  assert.equal(s1?.pageId, 'page-2');
  assert.equal(s2?.pageId, 'page-2');
  // Site in cat-life remains on page-1
  assert.equal(s3?.pageId, 'page-1');
});

test('CategoryTabs: Configurable maxNavCategories folds categories correctly', () => {
  const computeSplit = (cats, maxNav = 6) => {
    if (maxNav > 0 && cats.length > maxNav) {
      return {
        visible: cats.slice(0, maxNav),
        overflow: cats.slice(maxNav),
      };
    }
    return {
      visible: cats,
      overflow: [],
    };
  };

  const tenCats = Array.from({ length: 10 }, (_, i) => ({ id: `cat-${i}`, name: `Cat ${i}` }));

  // Limit 6 (default): 6 visible, 4 overflow
  const resDefault = computeSplit(tenCats, 6);
  assert.equal(resDefault.visible.length, 6);
  assert.equal(resDefault.overflow.length, 4);

  // Limit 4: 4 visible, 6 overflow
  const res4 = computeSplit(tenCats, 4);
  assert.equal(res4.visible.length, 4);
  assert.equal(res4.overflow.length, 6);

  // Limit 0 (Unlimited): 10 visible, 0 overflow
  const resUnlimited = computeSplit(tenCats, 0);
  assert.equal(resUnlimited.visible.length, 10);
  assert.equal(resUnlimited.overflow.length, 0);
});

test('BookmarkImport: Tree cascading selection and tri-state calculation', () => {
  const tree = [
    {
      id: 'root-1',
      title: '书签栏',
      children: [
        {
          id: 'sub-dev',
          title: '开发',
          children: [
            { id: 'sub-fe', title: '前端', children: [{ id: 'bm1', title: 'Vue', url: 'https://vuejs.org' }] },
            { id: 'sub-be', title: '后端', children: [{ id: 'bm2', title: 'Go', url: 'https://golang.org' }] },
          ],
        },
      ],
    },
  ];

  function getDescendantFolderIds(node) {
    const ids = [];
    if (node.children) {
      ids.push(node.id);
      for (const child of node.children) {
        if (child.children) {
          ids.push(...getDescendantFolderIds(child));
        }
      }
    }
    return ids;
  }

  function toggleFolder(selectedIds, targetNode) {
    const subtreeIds = getDescendantFolderIds(targetNode);
    const allSelected = subtreeIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      const toRemove = new Set(subtreeIds);
      return selectedIds.filter((id) => !toRemove.has(id));
    } else {
      const toAdd = subtreeIds.filter((id) => !selectedIds.includes(id));
      return [...selectedIds, ...toAdd];
    }
  }

  const devNode = tree[0].children[0];
  const feNode = devNode.children[0];

  // 1. Initial selection of 'devNode' selects 'sub-dev', 'sub-fe', and 'sub-be'
  let selected = toggleFolder([], devNode);
  assert.equal(selected.includes('sub-dev'), true);
  assert.equal(selected.includes('sub-fe'), true);
  assert.equal(selected.includes('sub-be'), true);

  // 2. Deselecting only 'sub-fe' manually:
  selected = toggleFolder(selected, feNode);
  assert.equal(selected.includes('sub-fe'), false);
  assert.equal(selected.includes('sub-dev'), true);
  assert.equal(selected.includes('sub-be'), true);

  // Check tri-state for 'devNode'
  const devSubtreeIds = getDescendantFolderIds(devNode);
  const selectedCount = devSubtreeIds.filter((id) => selected.includes(id)).length;
  const isAllSelected = selectedCount === devSubtreeIds.length;
  const isIndeterminate = selectedCount > 0 && selectedCount < devSubtreeIds.length;

  assert.equal(isAllSelected, false);
  assert.equal(isIndeterminate, true);

  // 3. Clicking indeterminate 'devNode' again re-selects all descendants
  selected = toggleFolder(selected, devNode);
  assert.equal(selected.includes('sub-fe'), true);
  assert.equal(selected.includes('sub-be'), true);

  // 4. Clicking fully selected 'devNode' deselects all descendants
  selected = toggleFolder(selected, devNode);
  assert.equal(selected.includes('sub-dev'), false);
  assert.equal(selected.includes('sub-fe'), false);
  assert.equal(selected.includes('sub-be'), false);
});

test('Grid Pages: activeGridPageId is persisted and restored via loadAppState', async () => {
  mockStorage.clear();
  const pages = [
    { id: 'page-1', name: '桌面 1', sortOrder: 0 },
    { id: 'page-2', name: '桌面 2', sortOrder: 1 },
    { id: 'page-3', name: '桌面 3', sortOrder: 2 },
  ];
  await saveGridPages(pages, 'normal');

  // Initial load defaults to page-1
  let state = await loadAppState('normal');
  assert.equal(state.activeGridPageId, 'page-1');

  // Switch to page-3 and persist
  await saveActiveGridPageId('page-3', 'normal');

  // Next tab loadAppState restores page-3
  state = await loadAppState('normal');
  assert.equal(state.activeGridPageId, 'page-3');

  // Deleting the active page-3 falls back to page-1
  await deleteGridPage('page-3', 'normal');
  state = await loadAppState('normal');
  assert.equal(state.activeGridPageId, 'page-1');
});

test('Grid Pages: isPageLocked defaults to false for default and legacy profiles', async () => {
  mockStorage.clear();

  let state = await loadAppState('normal');
  assert.equal(state.isPageLocked, false);
  assert.equal((await getProfileData('private')).isPageLocked, false);

  mockStorage.set(STORAGE_KEYS.PROFILE_DATA, JSON.stringify({
    version: 2,
    profiles: {
      normal: { sites: [], categories: [], activeCategoryId: 'all' },
      private: { sites: [], categories: [], activeCategoryId: 'all' },
    },
  }));

  state = await loadAppState('normal');
  assert.equal(state.isPageLocked, false);
  assert.equal((await getProfileData('normal')).isPageLocked, false);
});

test('Grid Pages: isPageLocked persists and reloads through loadAppState', async () => {
  mockStorage.clear();

  await savePageLocked(true, 'normal');
  assert.equal((await getProfileData('normal')).isPageLocked, true);
  assert.equal((await loadAppState('normal')).isPageLocked, true);

  await savePageLocked(false, 'normal');
  assert.equal((await loadAppState('normal')).isPageLocked, false);
});

test('Grid Pages Backup: exportAllData and importData preserve isPageLocked', async () => {
  mockStorage.clear();

  await savePageLocked(true, 'normal');
  const backup = await exportAllData(['normal']);
  assert.equal(JSON.parse(backup).profiles.normal.isPageLocked, true);

  mockStorage.clear();
  const result = await importData(backup);
  assert.equal(result.success, true);
  assert.equal((await loadAppState('normal')).isPageLocked, true);
});

test('Backup Export: selected spaces and credential option map to export arguments', () => {
  assert.deepEqual(buildBackupExportOptions(true, false, false), {
    profiles: ['normal'],
    includeCredentials: false,
  });
  assert.deepEqual(buildBackupExportOptions(false, true, true), {
    profiles: ['private'],
    includeCredentials: true,
  });
  assert.deepEqual(buildBackupExportOptions(true, true, true), {
    profiles: ['normal', 'private'],
    includeCredentials: true,
  });
  assert.equal(buildBackupExportOptions(false, false, true), null);
});

test('Backup Export: credentials are included only when explicitly requested', async () => {
  mockStorage.clear();
  const webdavPassword = 'dav-backup-test-secret';
  const gitToken = 'git-backup-test-secret';
  const syncSettings = { normal: false, private: true };

  await saveWebdavConfig({
    enabled: true,
    url: 'https://dav.example.com',
    username: 'backup-user',
    password: webdavPassword,
    syncPath: '/mytab/backup.json',
    autoSync: false,
    conflictStrategy: 'merge',
  });
  await saveGitConfig({
    enabled: true,
    provider: 'github',
    autoSync: false,
    mode: 'repo',
    owner: 'backup-owner',
    repo: 'mytab-backup',
    branch: 'main',
    path: 'mytab-backup.json',
    token: gitToken,
  });
  await saveProfileSyncSettings(syncSettings);

  const normalOnly = buildBackupExportOptions(true, false, false);
  const withoutCredentials = await exportAllData(normalOnly.profiles, normalOnly.includeCredentials);
  const safePayload = JSON.parse(withoutCredentials);
  assert.ok(safePayload.profiles.normal);
  assert.equal(safePayload.profiles.private, undefined);
  assert.equal(safePayload.webdav, undefined);
  assert.equal(safePayload.git, undefined);
  assert.equal(safePayload.syncSettings, undefined);
  assert.equal(withoutCredentials.includes(webdavPassword), false);
  assert.equal(withoutCredentials.includes(gitToken), false);

  const bothWithCredentials = buildBackupExportOptions(true, true, true);
  const withCredentials = await exportAllData(
    bothWithCredentials.profiles,
    bothWithCredentials.includeCredentials
  );
  const fullPayload = JSON.parse(withCredentials);
  assert.ok(fullPayload.profiles.normal);
  assert.ok(fullPayload.profiles.private);
  assert.equal(fullPayload.hasCredentials, true);
  assert.equal(fullPayload.webdav.password, webdavPassword);
  assert.equal(fullPayload.git.token, gitToken);
  assert.deepEqual(fullPayload.syncSettings, syncSettings);

  const privateOnly = buildBackupExportOptions(false, true, false);
  const privatePayload = JSON.parse(await exportAllData(privateOnly.profiles, privateOnly.includeCredentials));
  assert.equal(privatePayload.profiles.normal, undefined);
  assert.ok(privatePayload.profiles.private);
});

test('Grid Pages Sync: isPageLocked is preserved across payload and conflict strategies', () => {
  const localContainer = {
    version: 2,
    profiles: {
      normal: { sites: [], categories: [], activeCategoryId: 'all', isPageLocked: true },
      private: { sites: [], categories: [], activeCategoryId: 'all', isPageLocked: false },
    },
  };
  const payload = buildSyncPayload(localContainer, {}, { normal: true, private: true });

  assert.equal(payload.profiles.normal.isPageLocked, true);
  assert.equal(payload.profiles.private.isPageLocked, false);

  const remotePayload = {
    version: 2,
    timestamp: Date.now(),
    profiles: {
      normal: { sites: [], categories: [], activeCategoryId: 'all', isPageLocked: false },
    },
    settings: {},
  };
  const policy = { normal: true, private: false };

  const remote = applyRemotePayload(localContainer, {}, remotePayload, policy, 'remote');
  assert.equal(remote.updatedContainer.profiles.normal.isPageLocked, true);

  const local = applyRemotePayload(localContainer, {}, remotePayload, policy, 'local');
  assert.equal(local.updatedContainer.profiles.normal.isPageLocked, true);

  const merge = applyRemotePayload(localContainer, {}, remotePayload, policy, 'merge');
  assert.equal(merge.updatedContainer.profiles.normal.isPageLocked, true);

  const legacyRemote = { ...remotePayload, profiles: { normal: { ...remotePayload.profiles.normal } } };
  delete legacyRemote.profiles.normal.isPageLocked;
  const legacy = applyRemotePayload(localContainer, {}, legacyRemote, policy, 'remote');
  assert.equal(legacy.updatedContainer.profiles.normal.isPageLocked, true);
});

test('Grid Pages Backup: V1 and V2 imports refuse locked targets without changing stored data', async () => {
  mockStorage.clear();
  const lockedProfile = {
    sites: [{ id: 'local-site', title: 'Keep', url: 'https://local.example', categoryId: 'local-cat', sortOrder: 0, createdAt: 1, updatedAt: 1 }],
    categories: [{ id: 'local-cat', name: 'Local', sortOrder: 0, pageId: 'page-1' }],
    activeCategoryId: 'local-cat',
    gridPages: [{ id: 'page-1', name: 'Local page', sortOrder: 0 }],
    activeGridPageId: 'page-1',
    isPageLocked: true,
    freeLayouts: { 'page-1': { keep: { id: 'keep', type: 'clock', x: 1, y: 2, w: 3, h: 4 } } },
  };
  mockStorage.set(STORAGE_KEYS.PROFILE_DATA, JSON.stringify({
    version: 2,
    profiles: { normal: lockedProfile, private: { sites: [], categories: [], activeCategoryId: 'all', isPageLocked: false } },
  }));
  const settingsBefore = { updatedAt: 123, backgroundType: 'color', backgroundValue: '#111111' };
  mockStorage.set('mytab_settings', JSON.stringify(settingsBefore));
  const profileBefore = JSON.parse(mockStorage.get(STORAGE_KEYS.PROFILE_DATA)).profiles.normal;

  const v1Result = await importData(JSON.stringify({
    version: 1,
    sites: [{ id: 'remote-v1', title: 'Remote V1', url: 'https://remote-v1.example' }],
    categories: [{ id: 'remote', name: 'Remote', sortOrder: 0 }],
    settings: { backgroundValue: '#222222' },
  }));
  assert.equal(v1Result.success, false);
  assert.match(v1Result.error, /locked/i);
  assert.deepEqual(JSON.parse(mockStorage.get(STORAGE_KEYS.PROFILE_DATA)).profiles.normal, profileBefore);
  assert.deepEqual(JSON.parse(mockStorage.get('mytab_settings')), settingsBefore);

  const v2Result = await importData(JSON.stringify({
    version: 2,
    profiles: {
      normal: {
        sites: [{ id: 'remote-v2', title: 'Remote V2', url: 'https://remote-v2.example' }],
        categories: [{ id: 'remote', name: 'Remote', sortOrder: 0 }],
        activeCategoryId: 'remote',
      },
    },
    settings: { backgroundValue: '#333333' },
  }));
  assert.equal(v2Result.success, false);
  assert.match(v2Result.error, /locked/i);
  assert.deepEqual(JSON.parse(mockStorage.get(STORAGE_KEYS.PROFILE_DATA)).profiles.normal, profileBefore);
  assert.deepEqual(JSON.parse(mockStorage.get('mytab_settings')), settingsBefore);
});

test('Grid Pages Backup: legacy V1 import remains supported for unlocked profile', async () => {
  mockStorage.clear();
  const result = await importData(JSON.stringify({
    version: 1,
    sites: [{ id: 'legacy-site', title: 'Legacy', url: 'https://legacy.example' }],
    categories: [{ id: 'legacy-cat', name: 'Legacy', sortOrder: 0 }],
  }));
  assert.equal(result.success, true);
  assert.equal((await getProfileData('normal')).sites[0].id, 'legacy-site');
});

test('Grid Pages Sync: restore services refuse a locked current AppState before network access', async () => {
  const { restoreFromWebdav } = await import('../src/services/webdav.ts');
  const { restoreFromGit } = await import('../src/services/git.ts');
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error('network should not be called');
  };

  const state = {
    isPageLocked: true,
    settings: { language: 'en' },
    webdav: { enabled: true, url: 'https://dav.example', syncPath: 'backup.json' },
    git: { enabled: true, token: 'token', provider: 'github', mode: 'gist', gistId: 'gist-id' },
  };

  try {
    const webdavResult = await restoreFromWebdav(state);
    assert.equal(webdavResult.success, false);
    assert.match(webdavResult.message, /locked/i);

    const gitResult = await restoreFromGit(state);
    assert.equal(gitResult.success, false);
    assert.match(gitResult.message, /locked/i);
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Grid Pages Sync: WebDAV and Git re-check a lock enabled during remote fetch', async () => {
  const { executeWebdavSync } = await import('../src/services/webdav.ts');
  const { executeGitSync } = await import('../src/services/git.ts');
  const originalFetch = globalThis.fetch;
  const originalProfile = {
    sites: [{ id: 'local-site', title: 'Local', url: 'https://local.example', categoryId: 'local-cat', pageId: 'page-local', updatedAt: 10 }],
    categories: [{ id: 'local-cat', name: 'Local category', sortOrder: 0, pageId: 'page-local' }],
    activeCategoryId: 'local-cat',
    gridPages: [{ id: 'page-local', name: 'Local page', sortOrder: 0 }],
    activeGridPageId: 'page-local',
    pageCategoryMap: { 'page-local': 'local-cat' },
    freeLayouts: { 'page-local': { local: { id: 'local', type: 'clock', x: 1, y: 2, w: 3, h: 4 } } },
    settings: { backgroundValue: 'local-profile-background', updatedAt: 10 },
    isPageLocked: false,
  };
  const remotePayload = {
    version: 2,
    timestamp: 100,
    profiles: {
      normal: {
        sites: [{ id: 'remote-site', title: 'Remote', url: 'https://remote.example', categoryId: 'remote-cat', pageId: 'remote-page', updatedAt: 100 }],
        categories: [{ id: 'remote-cat', name: 'Remote category', sortOrder: 0, pageId: 'remote-page' }],
        activeCategoryId: 'remote-cat',
        gridPages: [{ id: 'remote-page', name: 'Remote page', sortOrder: 0 }],
        activeGridPageId: 'remote-page',
        freeLayouts: { 'remote-page': { remote: { id: 'remote', type: 'clock', x: 9, y: 8, w: 7, h: 6 } } },
        settings: { backgroundValue: 'remote-profile-background', updatedAt: 100 },
        isPageLocked: false,
      },
    },
    settings: { backgroundType: 'color', backgroundValue: 'remote-theme', updatedAt: 100 },
  };
  const lockedProfile = { ...originalProfile, isPageLocked: true };
  const initialContainer = {
    version: 2,
    profiles: {
      normal: originalProfile,
      private: { sites: [], categories: [], activeCategoryId: 'all', isPageLocked: false },
    },
  };
  const initialSettings = { backgroundType: 'color', backgroundValue: 'local-theme', updatedAt: 10 };
  const setStoredState = () => {
    mockStorage.set(STORAGE_KEYS.PROFILE_DATA, JSON.stringify(initialContainer));
    mockStorage.set('mytab_settings', JSON.stringify(initialSettings));
  };
  const assertLocalDataKept = () => {
    const stored = JSON.parse(mockStorage.get(STORAGE_KEYS.PROFILE_DATA));
    assert.deepEqual(stored.profiles.normal, lockedProfile);
    assert.deepEqual(JSON.parse(mockStorage.get('mytab_settings')), initialSettings);
  };
  const lockOnRemoteFetch = () => {
    const stored = JSON.parse(mockStorage.get(STORAGE_KEYS.PROFILE_DATA));
    stored.profiles.normal = lockedProfile;
    mockStorage.set(STORAGE_KEYS.PROFILE_DATA, JSON.stringify(stored));
  };

  const state = {
    profileId: 'normal',
    isPageLocked: false,
    settings: { ...initialSettings, language: 'en' },
    syncSettings: { normal: true, private: false },
    webdav: { enabled: true, url: 'https://dav.example', syncPath: 'backup.json', conflictStrategy: 'remote' },
    git: { enabled: true, token: 'token', provider: 'github', mode: 'gist', gistId: 'gist-id' },
  };

  try {
    setStoredState();
    globalThis.fetch = async (_url, options) => {
      if (options.method === 'GET') {
        lockOnRemoteFetch();
        return { ok: true, status: 200, json: async () => remotePayload };
      }
      throw new Error('remote strategy should not upload');
    };
    const webdavResult = await executeWebdavSync(state);
    assert.equal(webdavResult.success, true);
    assertLocalDataKept();

    setStoredState();
    globalThis.fetch = async (_url, options) => {
      if (options.method === 'GET') {
        lockOnRemoteFetch();
        return {
          ok: true,
          status: 200,
          json: async () => ({
            files: { 'mytab-backup.json': { content: JSON.stringify(remotePayload) } },
            history: [{ version: 'remote-sha' }],
          }),
        };
      }
      if (options.method === 'PATCH') {
        return { ok: true, status: 200, json: async () => ({}) };
      }
      throw new Error(`Unexpected Git request: ${options.method}`);
    };
    const gitResult = await executeGitSync(state);
    assert.equal(gitResult.success, true);
    assertLocalDataKept();
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Grid Pages: pageCategoryMap is persisted per desktop and restored via loadAppState', async () => {
  mockStorage.clear();
  const pages = [
    { id: 'page-1', name: '桌面 1', sortOrder: 0 },
    { id: 'page-2', name: '桌面 2', sortOrder: 1 },
  ];
  await saveGridPages(pages, 'normal');

  // Select category 'cat-work' on page-1
  const map1 = { 'page-1': 'cat-work' };
  await saveActiveCategory('cat-work', map1, 'normal');

  let state = await loadAppState('normal');
  assert.equal(state.pageCategoryMap?.['page-1'], 'cat-work');
  assert.equal(state.activeCategoryId, 'cat-work');

  // Select category 'cat-design' on page-2
  const map2 = { 'page-1': 'cat-work', 'page-2': 'cat-design' };
  await saveActiveCategory('cat-design', map2, 'normal');

  state = await loadAppState('normal');
  assert.equal(state.pageCategoryMap?.['page-1'], 'cat-work');
  assert.equal(state.pageCategoryMap?.['page-2'], 'cat-design');

  // Delete page-2 -> pageCategoryMap removes 'page-2'
  await deleteGridPage('page-2', 'normal');
  state = await loadAppState('normal');
  assert.equal(state.pageCategoryMap?.['page-1'], 'cat-work');
  assert.equal(state.pageCategoryMap?.['page-2'], undefined);
});

test('Grid Pages Sync: locked profiles retain sites, layout, profile settings, and normal theme settings', () => {
  const localProfile = {
    sites: [{ id: 'local-site', title: 'Local', url: 'https://local.example', categoryId: 'local-cat', pageId: 'page-local', updatedAt: 10 }],
    categories: [{ id: 'local-cat', name: 'Local category', sortOrder: 0, pageId: 'page-local' }],
    activeCategoryId: 'local-cat',
    gridPages: [{ id: 'page-local', name: 'Local page', sortOrder: 0 }],
    activeGridPageId: 'page-local',
    pageCategoryMap: { 'page-local': 'local-cat' },
    freeLayouts: { 'page-local': { widget: { id: 'widget', type: 'clock', x: 1, y: 2, w: 3, h: 4 } } },
    settings: { backgroundValue: 'local-profile-background', updatedAt: 10 },
    wallpaper: { backgroundValue: 'local-wallpaper' },
    isPageLocked: true,
  };
  const localContainer = {
    version: 2,
    profiles: {
      normal: localProfile,
      private: { sites: [], categories: [], activeCategoryId: 'all', isPageLocked: false },
    },
  };
  const localSettings = { backgroundType: 'color', backgroundValue: 'local-theme', updatedAt: 10 };
  const remotePayload = {
    version: 2,
    timestamp: 100,
    profiles: {
      normal: {
        sites: [{ id: 'remote-site', title: 'Remote', url: 'https://remote.example', categoryId: 'remote-cat', pageId: 'remote-page', updatedAt: 100 }],
        categories: [{ id: 'remote-cat', name: 'Remote category', sortOrder: 0, pageId: 'remote-page' }],
        activeCategoryId: 'remote-cat',
        gridPages: [{ id: 'remote-page', name: 'Remote page', sortOrder: 0 }],
        activeGridPageId: 'remote-page',
        pageCategoryMap: { 'remote-page': 'remote-cat' },
        freeLayouts: { 'remote-page': { other: { id: 'other', type: 'clock', x: 9, y: 8, w: 7, h: 6 } } },
        settings: { backgroundValue: 'remote-profile-background', updatedAt: 100 },
        wallpaper: { backgroundValue: 'remote-wallpaper' },
        isPageLocked: false,
      },
    },
    settings: { ...localSettings, backgroundValue: 'remote-theme', updatedAt: 100 },
  };

  for (const strategy of ['remote', 'local', 'merge']) {
    const result = applyRemotePayload(localContainer, localSettings, remotePayload, { normal: true, private: false }, strategy);
    assert.deepEqual(result.updatedContainer.profiles.normal, localProfile, `normal profile must remain identical for ${strategy}`);
    assert.deepEqual(result.updatedSettings, localSettings, `normal theme settings must remain identical for ${strategy}`);
  }
});

test('Grid Pages Sync: buildSyncPayload packages multi-desktop gridPages, activeGridPageId, and pageCategoryMap', () => {
  const container = {
    version: 2,
    profiles: {
      normal: {
        sites: [{ id: 's1', title: 'GitHub', url: 'https://github.com', categoryId: 'cat-1', pageId: 'page-1' }],
        categories: [{ id: 'cat-1', name: '开发', pageId: 'page-1' }, { id: 'cat-2', name: '设计', pageId: 'page-2' }],
        activeCategoryId: 'cat-1',
        gridPages: [
          { id: 'page-1', name: '桌面 1', sortOrder: 0 },
          { id: 'page-2', name: '桌面 2', sortOrder: 1 },
        ],
        activeGridPageId: 'page-2',
        pageCategoryMap: { 'page-1': 'cat-1', 'page-2': 'cat-2' },
      },
      private: {
        sites: [],
        categories: [],
        activeCategoryId: 'all',
        gridPages: DEFAULT_GRID_PAGES,
        activeGridPageId: 'page-1',
        pageCategoryMap: { 'page-1': 'all' },
      },
    },
  };

  const payload = buildSyncPayload(container, {}, { normal: true, private: true });

  assert.ok(payload.profiles?.normal);
  assert.equal(payload.profiles.normal.gridPages?.length, 2);
  assert.equal(payload.profiles.normal.gridPages[1].id, 'page-2');
  assert.equal(payload.profiles.normal.activeGridPageId, 'page-2');
  assert.equal(payload.profiles.normal.pageCategoryMap?.['page-2'], 'cat-2');

  assert.ok(payload.profiles?.private);
  assert.equal(payload.profiles.private.gridPages?.length, 1);
});

test('Grid Pages Sync: applyRemotePayload restores multi-desktop structure and deduplicates sites', () => {
  const localContainer = {
    version: 2,
    profiles: {
      normal: {
        sites: [
          { id: 'site-github', title: 'GitHub', url: 'https://github.com', categoryId: 'work', pageId: 'page-1', updatedAt: 1000 },
        ],
        categories: [{ id: 'work', name: '工作', pageId: 'page-1' }],
        activeCategoryId: 'work',
        gridPages: DEFAULT_GRID_PAGES,
        activeGridPageId: 'page-1',
        pageCategoryMap: { 'page-1': 'work' },
      },
      private: { sites: [], categories: [], activeCategoryId: 'all' },
    },
  };

  const remotePayload = {
    version: 2,
    timestamp: Date.now(),
    profiles: {
      normal: {
        sites: [
          // Duplicate site with custom ID on remote, same URL, same category, same page
          { id: 'site-custom-1', title: 'GitHub Pro', url: 'https://github.com/', categoryId: 'work', pageId: 'page-1', updatedAt: 2000 },
          // Site on desktop 2
          { id: 'site-figma', title: 'Figma', url: 'https://figma.com', categoryId: 'design', pageId: 'page-2', updatedAt: 2000 },
        ],
        categories: [
          { id: 'work', name: '工作', pageId: 'page-1' },
          { id: 'design', name: '设计与灵感', pageId: 'page-2' },
        ],
        activeCategoryId: 'design',
        gridPages: [
          { id: 'page-1', name: '工作台', sortOrder: 0 },
          { id: 'page-2', name: '设计创作', sortOrder: 1 },
        ],
        activeGridPageId: 'page-2',
        pageCategoryMap: { 'page-1': 'work', 'page-2': 'design' },
      },
    },
    settings: {},
  };

  // Test 'remote' overwrite strategy
  const resRemote = applyRemotePayload(localContainer, {}, remotePayload, { normal: true, private: false }, 'remote');
  const normalProfile = resRemote.updatedContainer.profiles.normal;

  assert.equal(normalProfile.gridPages?.length, 2);
  assert.equal(normalProfile.gridPages[1].name, '设计创作');
  assert.equal(normalProfile.activeGridPageId, 'page-2');
  assert.equal(normalProfile.pageCategoryMap?.['page-2'], 'design');
  assert.equal(normalProfile.categories.length, 2);
  assert.equal(normalProfile.sites.length, 2); // No duplicate github shortcuts

  // Test 'merge' strategy with site deduplication
  const resMerge = applyRemotePayload(localContainer, {}, remotePayload, { normal: true, private: false }, 'merge');
  const mergedNormal = resMerge.updatedContainer.profiles.normal;

  assert.equal(mergedNormal.gridPages?.length, 2);
  assert.equal(mergedNormal.pageCategoryMap?.['page-2'], 'design');
  // Duplicate github.com should be merged into 1 site, not 2!
  const githubSites = mergedNormal.sites.filter(s => s.url.includes('github.com'));
  assert.equal(githubSites.length, 1);
  assert.equal(githubSites[0].title, 'GitHub Pro'); // Kept newer title from remote
});

test('Grid Pages Backup: exportAllData & importData restore multi-desktop structure', async () => {
  mockStorage.clear();

  const pages = [
    { id: 'page-1', name: '主桌面', sortOrder: 0 },
    { id: 'page-2', name: '副桌面', sortOrder: 1 },
  ];
  await saveGridPages(pages, 'normal');
  await saveActiveGridPageId('page-2', 'normal');
  await savePageCategoryMap({ 'page-1': 'cat-1', 'page-2': 'cat-2' }, 'normal');

  const jsonBackup = await exportAllData(['normal']);
  assert.ok(jsonBackup.includes('副桌面'));

  // Reset to single page
  mockStorage.clear();
  let state = await loadAppState('normal');
  assert.equal(state.gridPages?.length, 1);

  // Restore from JSON backup
  const importRes = await importData(jsonBackup);
  assert.equal(importRes.success, true);

  state = await loadAppState('normal');
  assert.equal(state.gridPages?.length, 2);
  assert.equal(state.gridPages[1].name, '副桌面');
  assert.equal(state.activeGridPageId, 'page-2');
  assert.equal(state.pageCategoryMap?.['page-2'], 'cat-2');
});

test('Grid Pages: moveSiteToGridPage moves single site to target desktop page', async () => {
  mockStorage.clear();

  const initialSites = [
    { id: 'site-1', title: 'Site 1', url: 'https://site1.com', categoryId: 'cat-1', pageId: 'page-1' },
    { id: 'site-2', title: 'Site 2', url: 'https://site2.com', categoryId: 'cat-1', pageId: 'page-1' },
  ];
  await saveSites(initialSites, 'normal');

  // Move site-1 to page-2 with category 'cat-2'
  await moveSiteToGridPage('site-1', 'page-2', 'cat-2', 'normal');

  const profile = await getProfileData('normal');
  const site1 = profile.sites.find((s) => s.id === 'site-1');
  const site2 = profile.sites.find((s) => s.id === 'site-2');

  assert.equal(site1.pageId, 'page-2');
  assert.equal(site1.categoryId, 'cat-2');
  assert.equal(site2.pageId, 'page-1');
  assert.equal(site2.categoryId, 'cat-1');
});

test('Grid Pages: importData and loadAppState normalize legacy or dangling pageId', async () => {
  mockStorage.clear();

  // Simulated backup data with custom desktop IDs where sites have legacy pageId ('page-1' or undefined or dangling)
  const legacyBackup = {
    version: 2,
    timestamp: Date.now(),
    profiles: {
      normal: {
        gridPages: [
          { id: 'page-custom-1', name: '工作桌面', sortOrder: 0 },
          { id: 'page-custom-2', name: '娱乐桌面', sortOrder: 1 },
        ],
        activeGridPageId: 'page-custom-1',
        categories: [
          { id: 'cat-1', name: '工作分类', pageId: 'page-1' }, // Legacy pageId 'page-1' does not exist in gridPages
          { id: 'cat-2', name: '娱乐分类', pageId: 'page-custom-2' },
        ],
        sites: [
          { id: 's1', title: 'Site 1', url: 'https://1.com', categoryId: 'cat-1', pageId: 'page-1' }, // Legacy pageId 'page-1'
          { id: 's2', title: 'Site 2', url: 'https://2.com', categoryId: 'cat-1' }, // Missing pageId
          { id: 's3', title: 'Site 3', url: 'https://3.com', categoryId: 'cat-2', pageId: 'page-custom-2' },
        ],
        pageCategoryMap: { 'page-custom-1': 'cat-1', 'page-custom-2': 'cat-2' },
      },
    },
  };

  const res = await importData(JSON.stringify(legacyBackup));
  assert.equal(res.success, true);

  const state = await loadAppState('normal');
  assert.equal(state.gridPages?.length, 2);
  assert.equal(state.activeGridPageId, 'page-custom-1');

  // s1 and s2 should have been normalized to page-custom-1, s3 remains on page-custom-2
  const s1 = state.sites.find((s) => s.id === 's1');
  const s2 = state.sites.find((s) => s.id === 's2');
  const s3 = state.sites.find((s) => s.id === 's3');
  assert.equal(s1?.pageId, 'page-custom-1');
  assert.equal(s2?.pageId, 'page-custom-1');
  assert.equal(s3?.pageId, 'page-custom-2');

  // cat-1 should have been normalized to page-custom-1
  const cat1 = state.categories.find((c) => c.id === 'cat-1');
  const cat2 = state.categories.find((c) => c.id === 'cat-2');
  assert.equal(cat1?.pageId, 'page-custom-1');
  assert.equal(cat2?.pageId, 'page-custom-2');
});

test('Grid Pages: Desktop context menu never shows current desktop in Move To options', () => {
  const gridPages = [
    { id: 'page-custom-1', name: '桌面 1', sortOrder: 0 },
    { id: 'page-custom-2', name: '桌面 2', sortOrder: 1 },
  ];

  // Helper simulating the filter logic used in SiteCard and CategoryTabs
  function getMoveTargets(site, currentPageId, activeGridPageId) {
    const currentDesktopId =
      currentPageId ||
      (site.pageId && gridPages.some((p) => p.id === site.pageId) ? site.pageId : undefined) ||
      (activeGridPageId && gridPages.some((p) => p.id === activeGridPageId) ? activeGridPageId : undefined) ||
      gridPages[0]?.id;
    return gridPages.filter((p) => p.id !== currentDesktopId);
  }

  // Case 1: Site physically rendered on Desktop 1 (currentPageId = 'page-custom-1') with legacy pageId = 'page-1'
  const siteWithLegacyPageId = { id: 's1', title: 'Test', url: 'https://test.com', pageId: 'page-1' };
  const targets1 = getMoveTargets(siteWithLegacyPageId, 'page-custom-1', 'page-custom-1');
  assert.equal(targets1.length, 1);
  assert.equal(targets1[0].id, 'page-custom-2');
  assert.equal(targets1.some((p) => p.id === 'page-custom-1'), false);

  // Case 2: Site with missing pageId rendered on Desktop 1
  const siteNoPageId = { id: 's2', title: 'Test', url: 'https://test.com' };
  const targets2 = getMoveTargets(siteNoPageId, 'page-custom-1', 'page-custom-2');
  assert.equal(targets2.length, 1);
  assert.equal(targets2[0].id, 'page-custom-2');
  assert.equal(targets2.some((p) => p.id === 'page-custom-1'), false);

  // Case 3: Site rendered on Desktop 2
  const siteOnPage2 = { id: 's3', title: 'Test', url: 'https://test.com', pageId: 'page-custom-2' };
  const targets3 = getMoveTargets(siteOnPage2, 'page-custom-2', 'page-custom-1');
  assert.equal(targets3.length, 1);
  assert.equal(targets3[0].id, 'page-custom-1');
  assert.equal(targets3.some((p) => p.id === 'page-custom-2'), false);
});

test('Grid Pages: SiteModal category resolution correctly preserves site categoryId', () => {
  const categories = [
    { id: 'cloud', name: 'Cloud', sortOrder: 0, pageId: 'page-1' },
    { id: 'news', name: 'News', sortOrder: 1, pageId: 'page-1' },
    { id: 'media', name: 'Media', sortOrder: 2, pageId: 'page-1' },
  ];
  const gridPages = [{ id: 'page-1', name: '桌面 1', sortOrder: 0 }];
  const defaultPageId = 'page-1';

  function resolveModalCategory(editingSite, activeCategoryId) {
    const siteCategory = editingSite?.categoryId ? categories.find((c) => c.id === editingSite.categoryId) : undefined;
    const initialPageId = editingSite
      ? (editingSite.pageId && gridPages.some((p) => p.id === editingSite.pageId))
        ? editingSite.pageId
        : (siteCategory?.pageId && gridPages.some((p) => p.id === siteCategory.pageId))
          ? siteCategory.pageId
          : defaultPageId
      : defaultPageId;

    const pageCats = categories.filter(
      (c) => c.id !== 'all' && (c.pageId && gridPages.some((p) => p.id === c.pageId) ? c.pageId : defaultPageId) === initialPageId
    );
    const availableCategories = (editingSite?.categoryId && editingSite.categoryId !== 'all' && !pageCats.some((c) => c.id === editingSite.categoryId))
      ? [...pageCats, categories.find((c) => c.id === editingSite.categoryId && c.id !== 'all')].filter(Boolean)
      : pageCats;

    if (editingSite?.categoryId) {
      return { resolvedCategoryId: editingSite.categoryId, availableCategories };
    }
    if (activeCategoryId !== 'all' && activeCategoryId !== 'uncategorized' && availableCategories.some((c) => c.id === activeCategoryId)) {
      return { resolvedCategoryId: activeCategoryId, availableCategories };
    }
    return { resolvedCategoryId: availableCategories[0]?.id || 'all', availableCategories };
  }

  // Editing a site in "news" category MUST resolve to "news", never "cloud"
  const newsSite = { id: 'site-news-1', title: 'BBC News', url: 'https://bbc.com', categoryId: 'news' };
  const resNews = resolveModalCategory(newsSite, 'all');
  assert.equal(resNews.resolvedCategoryId, 'news');
  assert.ok(resNews.availableCategories.some((c) => c.id === 'news'));

  // Editing a site in "media" category MUST resolve to "media", never "cloud"
  const mediaSite = { id: 'site-media-1', title: 'YouTube', url: 'https://youtube.com', categoryId: 'media' };
  const resMedia = resolveModalCategory(mediaSite, 'all');
  assert.equal(resMedia.resolvedCategoryId, 'media');
  assert.ok(resMedia.availableCategories.some((c) => c.id === 'media'));

  // Adding a new site while on "media" tab defaults to "media"
  const resAddOnMedia = resolveModalCategory(null, 'media');
  assert.equal(resAddOnMedia.resolvedCategoryId, 'media');

  // Adding a new site while on "All" tab defaults to first available category
  const resAddOnAll = resolveModalCategory(null, 'all');
  assert.equal(resAddOnAll.resolvedCategoryId, 'cloud');
});

test('Storage: getGuidedModes resets guidedModes and updates version when upgrading to CURRENT_TOUR_VERSION', async () => {
  const { getGuidedModes, markModeGuided, resetGuidedModes, CURRENT_TOUR_VERSION, STORAGE_KEYS } = await import('../src/services/storage.ts');

  // 1. Simulate legacy storage where guidedModes was set in older version, but TOUR_VERSION is absent
  mockStorage.set(STORAGE_KEYS.GUIDED_MODES, JSON.stringify({ grid: true, board: true, list: true }));
  mockStorage.delete(STORAGE_KEYS.TOUR_VERSION);

  const initialModes = await getGuidedModes();
  assert.deepEqual(initialModes, {}, 'Upgraded user should have guidedModes reset so new tour triggers');
  assert.equal(JSON.parse(mockStorage.get(STORAGE_KEYS.TOUR_VERSION)), CURRENT_TOUR_VERSION, 'TOUR_VERSION should be updated to current');

  // 2. Mark mode as guided
  const afterMark = await markModeGuided('grid');
  assert.equal(afterMark.grid, true);

  // 3. Subsequent calls should retain guided status
  const subsequentModes = await getGuidedModes();
  assert.equal(subsequentModes.grid, true, 'Subsequent calls must preserve guided status');
});




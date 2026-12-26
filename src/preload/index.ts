import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/types'

const call =
  (channel: string) =>
  async (...args: unknown[]): Promise<any> => {
    try {
      return await ipcRenderer.invoke(channel, ...args)
    } catch (e) {
      throw new Error(String((e as Error).message).replace(/^Error invoking remote method '[^']*': (Error: )?/, ''))
    }
  }

const api: Api = {
  platform: process.platform,
  getSettings: call('settings:get'),
  setSettings: call('settings:set'),
  setLanguage: call('settings:language'),
  wiimDiscover: call('wiim:discover'),
  wiimProbe: call('wiim:probe'),
  wiimRefresh: call('wiim:refresh'),
  wiimStatus: call('wiim:status'),
  wiimCommand: call('wiim:command'),
  wiimQueue: call('wiim:queue'),
  wiimPlay: call('wiim:play'),
  chooseFolder: call('folder:choose'),
  checkFolder: call('folder:check'),
  listDir: call('library:list'),
  collectTracks: call('library:collect'),
  search: call('library:search'),
  refresh: call('library:refresh'),
  metadata: call('library:metadata'),
  listPlaylists: call('playlists:list'),
  loadPlaylist: call('playlists:load'),
  savePlaylist: call('playlists:save'),
  renamePlaylist: call('playlists:rename'),
  deletePlaylist: call('playlists:delete'),
  setDirty: (d) => ipcRenderer.send('app:dirty', d),
  closeNow: () => ipcRenderer.send('app:close'),
  onCloseRequest: (cb) => {
    const f = (): void => cb()
    ipcRenderer.on('app:close-request', f)
    return () => ipcRenderer.off('app:close-request', f)
  }
}

contextBridge.exposeInMainWorld('api', api)

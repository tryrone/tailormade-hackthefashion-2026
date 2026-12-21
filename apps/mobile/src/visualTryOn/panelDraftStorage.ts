import { Directory, File, Paths } from 'expo-file-system';
import * as Crypto from 'expo-crypto';
import { panelDraftRepository } from './panelDraftRepository';
import { nativePanelDraftIO, type PanelDirectory } from './nativePanelDraftIO';
export const panelEdits = panelDraftRepository(
  nativePanelDraftIO({
    root: (owner) => new Directory(Paths.document, 'development-panel-edits-v1', owner),
    isDirectory: (value): value is PanelDirectory => value instanceof Directory,
    file: (directory, name) => new File(directory as Directory, name),
    hash: (text) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text),
    now: Date.now,
    uuid: Crypto.randomUUID,
  }),
);

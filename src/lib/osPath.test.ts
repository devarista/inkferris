import { describe, it, expect } from 'vitest'
import { baseName, isNotePath, normalizePath, parentPath, relativeTo } from './osPath'

describe('normalizePath', () => {
  it('turns Windows separators into forward slashes', () => {
    expect(normalizePath('C:\\Users\\me\\vault\\a.md')).toBe('C:/Users/me/vault/a.md')
  })
  it('leaves an already-normalized path alone', () => {
    expect(normalizePath('/home/me/a.md')).toBe('/home/me/a.md')
  })
  it('handles mixed separators', () => {
    expect(normalizePath('C:\\a/b\\c.md')).toBe('C:/a/b/c.md')
  })
})

describe('isNotePath', () => {
  it('accepts .md in any case, with either separator', () => {
    expect(isNotePath('C:\\v\\A.MD')).toBe(true)
    expect(isNotePath('/v/a.md')).toBe(true)
  })
  it('rejects other extensions and a bare folder', () => {
    expect(isNotePath('C:/v/a.txt')).toBe(false)
    expect(isNotePath('C:/v/folder')).toBe(false)
  })
  it('does not accept .md in the middle of the name', () => {
    expect(isNotePath('C:/v/a.md.txt')).toBe(false)
  })
})

describe('parentPath', () => {
  it('splits a Windows note path from its folder', () => {
    expect(parentPath('C:\\v\\sub\\a.md')).toBe('C:/v/sub')
  })
  it('keeps the drive root as the parent of a note at the top of a drive', () => {
    expect(parentPath('C:/a.md')).toBe('C:/')
  })
  it('keeps a filesystem root', () => {
    expect(parentPath('/a.md')).toBe('/')
  })
  it('returns a path with no separator unchanged', () => {
    expect(parentPath('a.md')).toBe('a.md')
  })
})

describe('baseName', () => {
  it('is the vault-relative path once the folder is the vault', () => {
    expect(baseName('C:\\v\\sub\\a.md')).toBe('a.md')
  })
  it('agrees with parentPath: parent plus name is the normalized path', () => {
    const p = 'C:\\v\\sub\\a.md'
    expect(`${parentPath(p)}/${baseName(p)}`).toBe(normalizePath(p))
  })
})

describe('relativeTo', () => {
  it('is empty when the paths name the same folder, case and separators aside', () => {
    expect(relativeTo('C:\\Users\\Me\\Vault', 'c:/users/me/vault')).toBe('')
  })
  it('returns the subfolder path for a note folder inside the vault', () => {
    expect(relativeTo('C:\\v\\sub\\deep', 'C:/v')).toBe('sub/deep')
  })
  it('ignores a trailing separator on the root', () => {
    expect(relativeTo('C:/v/sub', 'C:/v/')).toBe('sub')
  })
  it('keeps the original case of the relative path', () => {
    expect(relativeTo('C:/Vault/Sub', 'c:/vault')).toBe('Sub')
  })
  it('treats a drive root as an ancestor of everything on it', () => {
    expect(relativeTo('C:/v/sub', 'C:/')).toBe('v/sub')
    expect(relativeTo('/home/me', '/')).toBe('home/me')
  })
  it('is null for a path outside the root', () => {
    expect(relativeTo('C:/other/sub', 'C:/v')).toBeNull()
  })
  it('does not treat a shared prefix as inside', () => {
    expect(relativeTo('C:/vault/x', 'C:/v')).toBeNull()
  })
})

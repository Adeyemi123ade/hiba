import { describe, expect, it } from 'vitest'
import { insertSpoken } from './insert-spoken'

describe('adding spoken words to a draft (HPD-188)', () => {
  it('adds at the end when there is no cursor, keeping everything that was there', () => {
    expect(insertSpoken('My first line.', 'And a second thought.').text).toBe('My first line. And a second thought.')
  })
  it('adds at the cursor without deleting the text around it', () => {
    const r = insertSpoken('Start end', 'middle', 6)
    expect(r.text).toBe('Start middle end')
    expect(r.caret).toBe('Start middle'.length)
  })
  it('fills an empty box and ignores silence', () => {
    expect(insertSpoken('', '  Hello  ').text).toBe('Hello')
    expect(insertSpoken('Keep me', '   ').text).toBe('Keep me')
  })
  it('does not double spaces next to a line break', () => {
    expect(insertSpoken('Line one\n', 'Line two').text).toBe('Line one\nLine two')
  })
  it('treats a cursor outside the text as the end', () => {
    expect(insertSpoken('abc', 'd', 99).text).toBe('abc d')
  })
})

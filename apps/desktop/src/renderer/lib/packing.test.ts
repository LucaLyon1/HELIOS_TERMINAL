import { describe, expect, it } from 'vitest'

import { fillRows } from './packing'

const spans = (items: Parameters<typeof fillRows>[0], cols = 3) =>
  Object.fromEntries(fillRows(items, cols))

describe('fillRows (spec canvas-layout)', () => {
  it('ragged row: the 1-wide card widens, the 3-wide card starts a new row', () => {
    expect(
      spans([
        { id: 'a', span: 1 },
        { id: 'b', span: 3 },
      ])
    ).toEqual({ a: 3, b: 3 })
  })

  it('last row: a lone 1-wide card fills it', () => {
    expect(
      spans([
        { id: 'a', span: 2 },
        { id: 'b', span: 1 },
        { id: 'c', span: 1 },
      ])
    ).toEqual({ a: 2, b: 1, c: 3 })
  })

  it('already full rows keep their spans', () => {
    expect(
      spans([
        { id: 'a', span: 2 },
        { id: 'b', span: 1 },
        { id: 'c', span: 1 },
        { id: 'd', span: 2 },
      ])
    ).toEqual({ a: 2, b: 1, c: 1, d: 2 })
  })

  it('a header closes the row and takes a full row', () => {
    expect(
      spans([
        { id: 'a', span: 1 },
        { id: 'h', span: 1, fullWidth: true },
        { id: 'b', span: 2 },
        { id: 'c', span: 1 },
      ])
    ).toEqual({ a: 3, h: 3, b: 2, c: 1 })
  })

  it('spans are capped at the effective columns', () => {
    expect(
      spans(
        [
          { id: 'a', span: 3 },
          { id: 'b', span: 1 },
        ],
        2
      )
    ).toEqual({ a: 2, b: 2 })
    expect(
      spans(
        [
          { id: 'a', span: 2 },
          { id: 'b', span: 2 },
        ],
        1
      )
    ).toEqual({ a: 1, b: 1 })
  })

  it('never reorders: the widened card is the one before the overflow', () => {
    // KPI + statement fill row 1, health + DCF fill row 2: nothing widens or moves.
    expect(
      spans([
        { id: 'kpi', span: 1 },
        { id: 'fin', span: 2 },
        { id: 'hlth', span: 1 },
        { id: 'dcf', span: 2 },
      ])
    ).toEqual({ kpi: 1, fin: 2, hlth: 1, dcf: 2 })
  })
})

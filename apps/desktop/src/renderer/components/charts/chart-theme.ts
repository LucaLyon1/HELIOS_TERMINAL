/** lightweight-charts options from design tokens (DESIGN §7.2). */
import {
  ColorType,
  CrosshairMode,
  type DeepPartial,
  LineStyle,
  type TimeChartOptions,
} from 'lightweight-charts'

import {
  MONO_FONT,
  SERIES_ORDER,
  type TokenName,
  withAlpha,
} from 'renderer/lib/tokens'

export function baseChartOptions(
  t: Record<TokenName, string>,
  scales: { left: boolean; right: boolean }
): DeepPartial<TimeChartOptions> {
  const crossLine = {
    color: t['line-strong'],
    style: LineStyle.Dashed,
    width: 1 as const,
    labelBackgroundColor: t['bg-3'],
  }
  return {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: 'transparent' },
      textColor: t['text-lo'],
      fontFamily: MONO_FONT,
      fontSize: 11,
      attributionLogo: false,
    },
    grid: {
      vertLines: { visible: false },
      horzLines: { color: withAlpha(t.line, 0.6) },
    },
    leftPriceScale: { visible: scales.left, borderColor: t['line-strong'] },
    rightPriceScale: { visible: scales.right, borderColor: t['line-strong'] },
    timeScale: { borderColor: t['line-strong'] },
    // DESIGN §8: English labels by default, whatever the OS locale.
    localization: { locale: 'en-US' },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: crossLine,
      horzLine: crossLine,
    },
  }
}

/** Series colour: a palette token name in the prop wins (e.g. "amber"); anything
 * else (raw hex, CSS names) is ignored to keep charts on-token. */
export function seriesColor(
  t: Record<TokenName, string>,
  index: number,
  override?: string
): string {
  if (override && override in t) return t[override as TokenName]
  return t[SERIES_ORDER[index % SERIES_ORDER.length]]
}

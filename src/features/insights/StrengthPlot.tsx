import type { BucketSize, TimeBucket } from '@/domain/analytics';
import { dayBucketContext } from '@/domain/chartTimeline';
import type { Habit } from '@/domain/types';
import { t } from '@/i18n';
import type { light } from '@/theme';
import { SvgText } from '@/theme/SvgTypography';
import React from 'react';
import Svg, { Circle, Line, Polyline, Rect } from 'react-native-svg';
import { highlightOpacity, PLOT_HEIGHT, shortMonthLabel, startsNewYear, toggledHighlight } from './chartShared';
import { tileIndexRange, type TimelineTile } from './timelineTiles';

type Point = { x: number; y: number };

export const AXIS_WIDTH = 42;
const GRID_VALUES = [100, 80, 60, 40, 20, 0];
// Labels are centered on their bucket, so each tile also draws labels just outside its edges.
const LABEL_MARGIN = 80;
export const timelineSlot = (bucketSize: BucketSize) => (bucketSize === 'day' ? 32 : bucketSize === 'week' ? 60 : 52);
export function strengthGeometry(plotWidth: number, count: number, bucketSize: BucketSize, timeline: boolean) {
  const origin = timeline && bucketSize !== 'day' ? 8 : AXIS_WIDTH;
  const span = Math.max(1, plotWidth - 14 - origin);
  return { origin, span, step: span / Math.max(1, count - 1) };
}
const y = (value: number) => 160 - value * 1.4;

const percentFormat = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 0 });
const signedPercentFormat = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 0,
  signDisplay: 'always',
});
export const percent = (value: number, signed = false) =>
  (signed ? signedPercentFormat : percentFormat).format(value / 100);

export function StrengthAxis({ c }: { c: typeof light }) {
  return (
    <Svg width={AXIS_WIDTH} height={PLOT_HEIGHT} style={{ position: 'absolute', left: 0, top: 0 }}>
      {GRID_VALUES.map(value => (
        <SvgText key={value} x={34} y={y(value) + 4} textAnchor="end" fill={c.muted} fontSize={10}>
          {`${value}%`}
        </SvgText>
      ))}
    </Svg>
  );
}

type PlotOptions = {
  buckets: TimeBucket[];
  bucketSize: BucketSize;
  series: { habit: Habit; color: string; values: number[] }[];
  c: typeof light;
  width: number;
  plotWidth: number;
  timeline: boolean;
  drawProgress: number;
  highlightedId: string | null;
  onHighlight?: (id: string | null) => void;
  loading: boolean;
  showPoints: boolean;
  selectedKey?: string;
  onSelect?: (key: string) => void;
};

/** Share geometry and label rules across the visible tiles of a single chart. */
export function createStrengthPlot({
  buckets,
  bucketSize,
  series,
  c,
  width,
  plotWidth,
  timeline,
  drawProgress,
  highlightedId,
  onHighlight,
  loading,
  showPoints,
  selectedKey,
  onSelect,
}: PlotOptions) {
  const count = buckets.length;
  const { origin: left, span, step } = strengthGeometry(plotWidth, count, bucketSize, timeline);
  const right = plotWidth - 14;
  const x = (index: number) => left + step * index;
  const stride = timeline
    ? 1
    : bucketSize === 'month'
      ? count <= 3
        ? 1
        : 3
      : Math.max(1, Math.ceil(count / Math.max(2, Math.floor(span / 32))));
  const revealX = plotWidth - Math.max(0, width - (timeline ? AXIS_WIDTH : 0)) * (1 - drawProgress);
  const dimmed = (id: string) => highlightOpacity(highlightedId, id);
  const toggleHighlight = (id: string) =>
    onHighlight ? () => onHighlight(toggledHighlight(highlightedId, id)) : undefined;

  /** The drawn part of one line between bucket indices, cut at the entrance reveal edge. */
  const linePoints = (values: number[], first: number, last: number) => {
    const points: Point[] = [];
    for (let index = first; index <= last; index++) {
      if (buckets[index].dates.size) points.push({ x: x(index), y: y(values[index]) });
    }
    const visible = points.filter(point => point.x <= revealX);
    const next = points.find(point => point.x > revealX);
    const previous = visible.at(-1);
    if (next && previous) {
      const slope = (next.y - previous.y) / (next.x - previous.x);
      visible.push({ x: revealX, y: previous.y + slope * (revealX - previous.x) });
    }
    return visible.map(point => `${point.x},${point.y}`).join(' ');
  };

  const showsLabel = (index: number) =>
    bucketSize === 'month'
      ? index % stride === 0
      : index === 0 || index === count - 1 || (index % stride === 0 && count - 1 - index >= stride);
  const hasYearContext = bucketSize === 'month' || bucketSize === 'quarter' || bucketSize === 'week';

  const bucketLabels = (index: number) => {
    const bucket = buckets[index];
    const label = bucketSize === 'month' ? shortMonthLabel(bucket.label) : bucket.label;
    const anchor = bucketSize === 'day' ? 'middle' : index === 0 ? 'start' : index === count - 1 ? 'end' : 'middle';
    const dayContext = bucketSize === 'day' ? dayBucketContext(buckets, index) : null;
    return (
      <React.Fragment key={bucket.key}>
        {showsLabel(index) && (
          <SvgText x={x(index)} y={178} textAnchor={anchor} fill={c.muted} fontSize={bucketSize === 'month' ? 9 : 11}>
            {label}
          </SvgText>
        )}
        {hasYearContext && startsNewYear(buckets, index) && (
          <SvgText x={x(index)} y={194} textAnchor={index === 0 ? 'start' : 'middle'} fill={c.muted} fontSize={11}>
            {bucket.key.slice(0, 4)}
          </SvgText>
        )}
        {dayContext && (
          <SvgText x={x(index)} y={194} textAnchor="middle" fill={c.muted} fontSize={11}>
            {dayContext}
          </SvgText>
        )}
      </React.Fragment>
    );
  };

  const accessibleSummary = (first: number, last: number) => {
    const parts: string[] = [];
    for (let index = first; index <= last; index++) {
      if (!buckets[index].dates.size) continue;
      const values = series.map(item => `${item.habit.name} ${percent(item.values[index])}`).join(', ');
      parts.push(`${buckets[index].key}: ${values}`);
    }
    return `${t('score')}. ${parts.join('; ')}`;
  };

  return function renderTile(tile: TimelineTile) {
    // Lines need the neighbouring point on each side to stay continuous across tiles.
    const drawn = tileIndexRange(tile, left, step, count, LABEL_MARGIN);
    const owned = tileIndexRange(tile, left, step, count, 0);
    const lineFirst = Math.max(0, drawn.first - 1);
    const lineLast = Math.min(count - 1, drawn.last + 1);
    const indices = Array.from(
      { length: Math.max(0, drawn.last - drawn.first + 1) },
      (_, offset) => drawn.first + offset,
    );
    return (
      <Svg
        key={tile.fromEnd}
        accessible
        accessibilityState={{ busy: loading }}
        accessibilityLabel={accessibleSummary(owned.first, owned.last)}
        width={tile.width}
        height={PLOT_HEIGHT}
        viewBox={`${tile.x} 0 ${tile.width} ${PLOT_HEIGHT}`}
      >
        {GRID_VALUES.map(value => (
          <React.Fragment key={value}>
            <Line x1={left} x2={right} y1={y(value)} y2={y(value)} stroke={c.line} />
            {!timeline && (
              <SvgText x={left - 8} y={y(value) + 4} textAnchor="end" fill={c.muted} fontSize={10}>
                {`${value}%`}
              </SvgText>
            )}
          </React.Fragment>
        ))}
        {series.map(item => (
          <React.Fragment key={item.habit.id}>
            <Polyline
              onPress={toggleHighlight(item.habit.id)}
              points={linePoints(item.values, lineFirst, lineLast)}
              fill="none"
              stroke={item.color}
              strokeWidth={highlightedId === item.habit.id ? 4 : 2}
              opacity={dimmed(item.habit.id)}
            />
            {showPoints &&
              indices.map(
                index =>
                  buckets[index].dates.size > 0 &&
                  x(index) <= revealX && (
                    <Circle
                      key={buckets[index].key}
                      cx={x(index)}
                      cy={y(item.values[index])}
                      r={selectedKey === buckets[index].key || highlightedId === item.habit.id ? 5 : 3.5}
                      opacity={dimmed(item.habit.id)}
                      fill={item.color}
                    />
                  ),
              )}
          </React.Fragment>
        ))}
        {indices.map(bucketLabels)}
        {onSelect &&
          indices.map(index => {
            const bucket = buckets[index];
            if (!bucket.dates.size || x(index) > revealX) return null;
            return (
              <Rect
                key={'select-' + bucket.key}
                x={x(index) - step / 2}
                y={0}
                width={step}
                height={180}
                fill={c.accent}
                fillOpacity={selectedKey === bucket.key ? 0.08 : 0}
                onPress={() => onSelect(bucket.key)}
              />
            );
          })}
      </Svg>
    );
  };
}

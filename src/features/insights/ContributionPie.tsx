import type { Habit } from '@/domain/types';
import { t } from '@/i18n';
import { SvgText } from '@/theme/SvgTypography';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { highlightOpacity, toggledHighlight } from './chartShared';

type Props = {
  items: { habit: Habit; active: number; color: string }[];
  total: number;
  showLabels: boolean;
  emptyColor: string;
  highlightedId: string | null;
  onHighlight: (id: string | null) => void;
};

const angle = (fraction: number) => fraction * 2 * Math.PI - Math.PI / 2;
const point = (fraction: number) => `${120 + 120 * Math.cos(angle(fraction))} ${120 + 120 * Math.sin(angle(fraction))}`;

export const contributionPercent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });

export function ContributionPie({ items, total, showLabels, emptyColor, highlightedId, onHighlight }: Props) {
  let offset = 0;
  const slices = [];
  for (const { habit, active, color } of items) {
    if (!active) continue;
    const fraction = active / total;
    const start = offset / total;
    offset += active;
    slices.push({
      habit,
      color,
      start,
      fraction,
      label: contributionPercent.format(fraction),
      opacity: highlightOpacity(highlightedId, habit.id),
    });
  }
  return (
    <View style={{ alignItems: 'center', paddingVertical: 20 }}>
      <Svg
        width={240}
        height={240}
        viewBox="0 0 240 240"
        accessible
        accessibilityLabel={
          t('habitContribution') + '. ' + slices.map(({ habit, label }) => habit.name + ': ' + label).join('; ')
        }
      >
        {!total && <Circle cx={120} cy={120} r={60} fill="none" stroke={emptyColor} strokeWidth={120} />}
        {slices.map(({ habit, color, fraction, start, opacity }) => {
          const props = { fill: color, opacity, onPress: () => onHighlight(toggledHighlight(highlightedId, habit.id)) };
          return fraction === 1 ? (
            <Circle key={habit.id} cx={120} cy={120} r={120} {...props} />
          ) : (
            <Path
              key={habit.id}
              d={`M 120 120 L ${point(start)} A 120 120 0 ${fraction > 0.5 ? 1 : 0} 1 ${point(start + fraction)} Z`}
              {...props}
            />
          );
        })}
        {showLabels &&
          slices.map(({ habit, fraction, start, opacity, label }) => {
            const mid = angle(start + fraction / 2),
              radius = fraction === 1 ? 0 : 84;
            return (
              <SvgText
                pointerEvents="none"
                key={'label-' + habit.id}
                x={120 + Math.cos(mid) * radius}
                y={120 + Math.sin(mid) * radius}
                textAnchor="middle"
                alignmentBaseline="central"
                fontSize={14}
                fontWeight="700"
                fill="white"
                opacity={opacity}
              >
                {label}
              </SvgText>
            );
          })}
      </Svg>
    </View>
  );
}

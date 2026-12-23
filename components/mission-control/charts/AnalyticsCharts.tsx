'use client';

import { useState } from 'react';
import { safePercentage } from '@/lib/utils/analytics';
import styles from '@/app/mission-control-27/mission-control.module.scss';

export interface DonutSegment {
    id: string;
    label: string;
    value: number;
    color: string;
    detail?: string;
}

interface DonutChartProps {
    ariaLabel: string;
    centerValue: string;
    centerCaption: string;
    segments: DonutSegment[];
    emptyMessage?: string;
}

export const TRACK_CHART_PALETTE = [
    '#8b5cf6',
    '#3b82f6',
    '#06b6d4',
    '#10b981',
    '#f59e0b',
    '#ec4899',
    '#6366f1',
    '#14b8a6',
    '#f97316',
    '#a855f7',
    '#0ea5e9',
    '#22c55e',
    '#eab308',
    '#f43f5e',
    '#818cf8',
] as const;

export function DonutChart({
    ariaLabel,
    centerValue,
    centerCaption,
    segments,
    emptyMessage = 'No records available yet.',
}: DonutChartProps) {
    const [hoveredId, setHoveredId] = useState<string | null>(null);
    const total = segments.reduce((sum, seg) => sum + seg.value, 0);
    const radius = 64;
    const circumference = 2 * Math.PI * radius;

    const slices = segments.reduce<
        Array<DonutSegment & { length: number; dashOffset: number; pctText: string }>
    >((acc, seg) => {
        if (total <= 0 || seg.value <= 0) {
            return acc;
        }
        const prevLength = acc.reduce((sum, item) => sum + item.length, 0);
        const fraction = seg.value / total;
        const length = fraction * circumference;
        const pct = safePercentage(seg.value, total).formatted;
        acc.push({
            ...seg,
            length,
            dashOffset: -prevLength,
            pctText: pct,
        });
        return acc;
    }, []);

    const activeSlice = slices.find((s) => s.id === hoveredId) ?? null;

    return (
        <div className={styles.donutLayout}>
            <div className={styles.donutSvgWrap}>
                <svg
                    viewBox="0 0 180 180"
                    className={styles.donutSvg}
                    role="img"
                    aria-label={ariaLabel}
                >
                    <title>{ariaLabel}</title>
                    <circle
                        cx="90"
                        cy="90"
                        r={radius}
                        fill="none"
                        stroke="rgba(148, 163, 184, 0.16)"
                        strokeWidth="22"
                    />
                    {slices.map((slice) => (
                        <circle
                            key={slice.id}
                            cx="90"
                            cy="90"
                            r={radius}
                            fill="none"
                            stroke={slice.color}
                            strokeWidth={hoveredId === slice.id ? 26 : 22}
                            strokeDasharray={`${slice.length} ${circumference}`}
                            strokeDashoffset={slice.dashOffset}
                            transform="rotate(-90 90 90)"
                            onMouseEnter={() => setHoveredId(slice.id)}
                            onMouseLeave={() => setHoveredId(null)}
                            style={{ transition: 'stroke-width 0.15s ease' }}
                        >
                            <title>
                                {slice.label}: {slice.value} ({slice.pctText})
                            </title>
                        </circle>
                    ))}
                </svg>

                <div className={styles.donutCenter}>
                    <strong>{activeSlice ? activeSlice.pctText : centerValue}</strong>
                    <span>{activeSlice ? activeSlice.label : centerCaption}</span>
                </div>
            </div>

            {total === 0 ? (
                <p className={styles.chartEmptyNote}>{emptyMessage}</p>
            ) : (
                <ul className={styles.donutLegend}>
                    {segments.map((seg) => {
                        const pct = safePercentage(seg.value, total).formatted;
                        return (
                            <li
                                key={seg.id}
                                className={
                                    hoveredId === seg.id
                                        ? styles.legendItemActive
                                        : styles.legendItem
                                }
                                onMouseEnter={() => setHoveredId(seg.id)}
                                onMouseLeave={() => setHoveredId(null)}
                            >
                                <span
                                    className={styles.legendSwatch}
                                    style={{ backgroundColor: seg.color }}
                                    aria-hidden="true"
                                />
                                <span className={styles.legendLabel}>{seg.label}</span>
                                <span className={styles.legendValue}>
                                    {seg.value} ({pct})
                                    {seg.detail ? ` · ${seg.detail}` : ''}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

export interface HorizontalBarItem {
    id: string;
    label: string;
    value: number;
    secondaryText?: string;
    color?: string;
}

interface HorizontalBarChartProps {
    ariaLabel: string;
    items: HorizontalBarItem[];
    unitLabel: string;
    emptyMessage?: string;
}

export function HorizontalBarChart({
    ariaLabel,
    items,
    unitLabel,
    emptyMessage = 'No data available.',
}: HorizontalBarChartProps) {
    if (items.length === 0) {
        return <p className={styles.chartEmptyNote}>{emptyMessage}</p>;
    }

    const maxVal = items.reduce((max, item) => (item.value > max ? item.value : max), 0);

    return (
        <div
            className={`${styles.barChartList} ${items.length > 10 ? styles.chartScrollArea : ''}`}
            role="list"
            aria-label={ariaLabel}
        >
            {items.map((item) => {
                const widthPct = maxVal > 0 ? (item.value / maxVal) * 100 : 0;
                return (
                    <div
                        key={item.id}
                        className={styles.barRow}
                        role="listitem"
                        title={`${item.label}: ${item.value} ${unitLabel}${item.secondaryText ? ` (${item.secondaryText})` : ''}`}
                    >
                        <div className={styles.barRowHeader}>
                            <span className={styles.barLabel}>{item.label}</span>
                            <span className={styles.barNumeric}>
                                <strong>{item.value}</strong> {unitLabel}
                                {item.secondaryText ? (
                                    <span className={styles.barSecondary}> · {item.secondaryText}</span>
                                ) : null}
                            </span>
                        </div>
                        <div className={styles.barTrack} aria-hidden="true">
                            <div
                                className={styles.barFill}
                                style={{
                                    width: `${widthPct}%`,
                                    background:
                                        item.color ||
                                        'linear-gradient(90deg, #7c3aed 0%, #3b82f6 100%)',
                                }}
                            />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

export interface StackedTrackItem {
    id: string;
    label: string;
    completed: number;
    pending: number;
    total: number;
    completionPercentage: number;
}

interface StackedProgressChartProps {
    ariaLabel: string;
    items: StackedTrackItem[];
    emptyMessage?: string;
}

export function StackedProgressChart({
    ariaLabel,
    items,
    emptyMessage = 'No tracks available.',
}: StackedProgressChartProps) {
    if (items.length === 0) {
        return <p className={styles.chartEmptyNote}>{emptyMessage}</p>;
    }

    const maxTotal = items.reduce(
        (max, item) => Math.max(max, item.completed + item.pending, item.total),
        0
    );

    return (
        <div className={styles.stackedWrap}>
            <div className={styles.stackedLegend}>
                <span>
                    <i className={styles.swatchDone} aria-hidden="true" />
                    Submitted
                </span>
                <span>
                    <i className={styles.swatchPending} aria-hidden="true" />
                    Pending (with selected track)
                </span>
            </div>

            <div
                className={`${styles.barChartList} ${items.length > 10 ? styles.chartScrollArea : ''}`}
                role="list"
                aria-label={ariaLabel}
            >
                {items.map((item) => {
                    const rowScale = maxTotal > 0 ? ((item.completed + item.pending) / maxTotal) * 100 : 0;
                    const sum = item.completed + item.pending;
                    const doneShare = sum > 0 ? (item.completed / sum) * 100 : 0;
                    const pendingShare = sum > 0 ? (item.pending / sum) * 100 : 0;
                    return (
                        <div
                            key={item.id}
                            className={styles.barRow}
                            role="listitem"
                            title={`${item.label}: ${item.completed} submitted, ${item.pending} pending (${item.completionPercentage.toFixed(1)}%)`}
                        >
                            <div className={styles.barRowHeader}>
                                <span className={styles.barLabel}>{item.label}</span>
                                <span className={styles.barNumeric}>
                                    <strong>{item.completed}</strong> done ·{' '}
                                    <span>{item.pending} pending</span> ({item.completionPercentage.toFixed(1)}%)
                                </span>
                            </div>
                            <div className={styles.barTrack} aria-hidden="true">
                                {sum > 0 && (
                                    <div
                                        className={styles.stackedGroup}
                                        style={{ width: `${rowScale}%` }}
                                    >
                                        {item.completed > 0 && (
                                            <div
                                                className={styles.stackedDone}
                                                style={{ width: `${doneShare}%` }}
                                            />
                                        )}
                                        {item.pending > 0 && (
                                            <div
                                                className={styles.stackedPending}
                                                style={{ width: `${pendingShare}%` }}
                                            />
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

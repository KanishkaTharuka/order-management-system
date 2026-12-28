import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '@/hooks/useTheme';
import { formatCurrencyLKR } from '@/utils/formatters';

export interface SeriesChartPoint {
  period: string;
  label: string;
  shortLabel: string;
  incomeLkr: number;
  expensesLkr: number;
  profitLkr: number;
}

export interface PieCategoryPoint {
  category: string;
  amountCents: number;
  valueLkr: number;
}

export interface ReportProfitChartPoint {
  period: string;
  label: string;
  shortLabel: string;
  incomeLkr: number;
  expensesLkr: number;
  profitLkr: number;
  cumulativeProfitLkr: number;
}

function formatCompactLkr(cents: number): string {
  const rupees = cents / 100;
  if (Math.abs(rupees) >= 1_000_000) return `Rs. ${(rupees / 1_000_000).toFixed(1)}M`;
  if (Math.abs(rupees) >= 1_000) return `Rs. ${(rupees / 1_000).toFixed(0)}k`;
  return `Rs. ${rupees.toFixed(0)}`;
}

export function IncomeExpenseComposedChart({ data }: { data: SeriesChartPoint[] }) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const gridColor = isDark ? '#1E293B' : '#E2E8F0';
  const axisColor = isDark ? '#94A3B8' : '#64748B';
  const tooltipBg = isDark ? '#171E27' : '#FFFFFF';
  const tooltipBorder = isDark ? '#1E293B' : '#E2E8F0';
  const tooltipText = isDark ? '#F1F5F9' : '#0F172A';
  const incomeColor = isDark ? '#34D399' : '#059669';
  const expenseColor = isDark ? '#F87171' : '#DC2626';
  const profitColor = isDark ? '#F85249' : '#ED352B';

  return (
    <div className="h-64 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="shortLabel"
            tick={{ fontSize: 11, fill: axisColor }}
            axisLine={{ stroke: gridColor }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: axisColor }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(val: number) => formatCompactLkr(Math.round(val * 100))}
            width={64}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: tooltipBg,
              borderColor: tooltipBorder,
              borderRadius: '8px',
              color: tooltipText,
              fontSize: '12px',
              boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.16)',
            }}
            itemStyle={{ color: tooltipText }}
            labelStyle={{ color: axisColor, marginBottom: '4px', fontWeight: 600 }}
            formatter={(value, name) => [
              formatCurrencyLKR(Number(value ?? 0)),
              String(name ?? ''),
            ]}
          />
          <Legend wrapperStyle={{ fontSize: '12px', color: axisColor }} />
          <Bar
            dataKey="incomeLkr"
            name="Income"
            fill={incomeColor}
            radius={[4, 4, 0, 0]}
            maxBarSize={26}
          />
          <Bar
            dataKey="expensesLkr"
            name="Expenses"
            fill={expenseColor}
            radius={[4, 4, 0, 0]}
            maxBarSize={26}
          />
          <Line
            type="monotone"
            dataKey="profitLkr"
            name="Net Profit"
            stroke={profitColor}
            strokeWidth={2.25}
            dot={{ r: 3, fill: profitColor }}
            activeDot={{ r: 5 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ExpenseCategoryDonutChart({
  data,
  colors,
}: {
  data: PieCategoryPoint[];
  colors: string[];
}) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const tooltipBg = isDark ? '#171E27' : '#FFFFFF';
  const tooltipBorder = isDark ? '#1E293B' : '#E2E8F0';
  const tooltipText = isDark ? '#F1F5F9' : '#0F172A';

  return (
    <div className="h-52 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="valueLkr"
            nameKey="category"
            innerRadius={52}
            outerRadius={78}
            paddingAngle={2}
            stroke={isDark ? '#11161D' : '#FFFFFF'}
            strokeWidth={2}
          >
            {data.map((entry, idx) => (
              <Cell key={entry.category} fill={colors[idx % colors.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              backgroundColor: tooltipBg,
              borderColor: tooltipBorder,
              borderRadius: '8px',
              color: tooltipText,
              fontSize: '12px',
              boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.16)',
            }}
            itemStyle={{ color: tooltipText }}
            formatter={(value) => formatCurrencyLKR(Number(value ?? 0))}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ProfitOverTimeChart({ data }: { data: ReportProfitChartPoint[] }) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const gridColor = isDark ? '#1E293B' : '#E2E8F0';
  const axisColor = isDark ? '#94A3B8' : '#64748B';
  const tooltipBg = isDark ? '#171E27' : '#FFFFFF';
  const tooltipBorder = isDark ? '#1E293B' : '#E2E8F0';
  const tooltipText = isDark ? '#F1F5F9' : '#0F172A';
  const positiveColor = isDark ? '#34D399' : '#059669';
  const negativeColor = isDark ? '#F87171' : '#B91C1C';
  const cumulativeColor = isDark ? '#F85249' : '#ED352B';

  return (
    <div className="h-[300px] w-full min-w-0" aria-label="Profit Over Time chart">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="shortLabel"
            tick={{ fontSize: 11, fill: axisColor }}
            axisLine={{ stroke: gridColor }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: axisColor }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(val: number) => formatCompactLkr(Math.round(val * 100))}
            width={68}
          />
          <ReferenceLine y={0} stroke={axisColor} strokeDasharray="3 3" />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload || payload.length === 0) return null;
              const point = payload[0]?.payload as ReportProfitChartPoint | undefined;
              if (!point) return null;
              return (
                <div
                  className="rounded-lg border px-3 py-2 text-xs shadow-popover tabular-nums"
                  style={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    color: tooltipText,
                  }}
                >
                  <p className="mb-1.5 font-semibold" style={{ color: axisColor }}>
                    {point.label}
                  </p>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-4">
                      <span style={{ color: axisColor }}>Income</span>
                      <span className="font-medium text-success">
                        {formatCurrencyLKR(point.incomeLkr)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span style={{ color: axisColor }}>Expenses</span>
                      <span className="font-medium text-destructive">
                        {formatCurrencyLKR(point.expensesLkr)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4 border-t border-border/60 pt-1">
                      <span style={{ color: axisColor }}>Net Profit</span>
                      <span
                        className="font-semibold"
                        style={{
                          color: point.profitLkr >= 0 ? positiveColor : negativeColor,
                        }}
                      >
                        {formatCurrencyLKR(point.profitLkr)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span style={{ color: axisColor }}>Cumulative</span>
                      <span className="font-medium" style={{ color: cumulativeColor }}>
                        {formatCurrencyLKR(point.cumulativeProfitLkr)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px', color: axisColor }} />
          <Bar dataKey="profitLkr" name="Net Profit" radius={[4, 4, 0, 0]} maxBarSize={28}>
            {data.map((entry) => (
              <Cell
                key={entry.period}
                fill={entry.profitLkr >= 0 ? positiveColor : negativeColor}
              />
            ))}
          </Bar>
          <Line
            type="monotone"
            dataKey="cumulativeProfitLkr"
            name="Cumulative Profit"
            stroke={cumulativeColor}
            strokeWidth={2.25}
            dot={data.length <= 31 ? { r: 2.5, fill: cumulativeColor } : false}
            activeDot={{ r: 5 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

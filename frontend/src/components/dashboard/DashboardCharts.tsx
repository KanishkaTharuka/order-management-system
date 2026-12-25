import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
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

function formatCompactLkr(cents: number): string {
  const rupees = cents / 100;
  if (Math.abs(rupees) >= 1_000_000) return `Rs. ${(rupees / 1_000_000).toFixed(1)}M`;
  if (Math.abs(rupees) >= 1_000) return `Rs. ${(rupees / 1_000).toFixed(0)}k`;
  return `Rs. ${rupees.toFixed(0)}`;
}

export function IncomeExpenseComposedChart({ data }: { data: SeriesChartPoint[] }) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const gridColor = isDark ? '#243041' : '#E5E7EB';
  const axisColor = isDark ? '#9CA3AF' : '#6B7280';
  const tooltipBg = isDark ? '#18202B' : '#FFFFFF';
  const tooltipBorder = isDark ? '#243041' : '#E5E7EB';
  const tooltipText = isDark ? '#E5E7EB' : '#111827';
  const incomeColor = isDark ? '#22C55E' : '#16A34A';
  const expenseColor = isDark ? '#EF4444' : '#B91C1C';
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
              borderRadius: '10px',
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
            maxBarSize={28}
          />
          <Bar
            dataKey="expensesLkr"
            name="Expenses"
            fill={expenseColor}
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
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

  const tooltipBg = isDark ? '#18202B' : '#FFFFFF';
  const tooltipBorder = isDark ? '#243041' : '#E5E7EB';
  const tooltipText = isDark ? '#E5E7EB' : '#111827';

  return (
    <div className="h-52 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="valueLkr"
            nameKey="category"
            innerRadius={50}
            outerRadius={78}
            paddingAngle={2}
            stroke={isDark ? '#121821' : '#FFFFFF'}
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
              borderRadius: '10px',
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

import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { MapPin, Plus } from 'lucide-react';
import { LocationEntry } from '@privateprofit/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/FormControls';

const locationSchema = z.object({
  province: z.string().trim().min(2, 'Province is required'),
  district: z.string().trim().min(2, 'District is required'),
  city: z.string().trim().min(2, 'City / Town is required'),
});

type LocationFormValues = z.infer<typeof locationSchema>;

interface LocationManagementViewProps {
  locations: LocationEntry[];
  onAddLocation: (province: string, district: string, city: string) => void;
  onToggleActive: (id: string) => void;
}

export function LocationManagementView({
  locations,
  onAddLocation,
  onToggleActive,
}: LocationManagementViewProps) {
  const [filterProvince, setFilterProvince] = useState('');
  const [filterDistrict, setFilterDistrict] = useState('');

  const provinces = useMemo(
    () => Array.from(new Set(locations.map((l) => l.province))).sort(),
    [locations],
  );

  const districts = useMemo(
    () =>
      Array.from(
        new Set(
          locations
            .filter((l) => !filterProvince || l.province === filterProvince)
            .map((l) => l.district),
        ),
      ).sort(),
    [locations, filterProvince],
  );

  const visibleLocations = useMemo(
    () =>
      locations.filter(
        (l) =>
          (!filterProvince || l.province === filterProvince) &&
          (!filterDistrict || l.district === filterDistrict),
      ),
    [locations, filterProvince, filterDistrict],
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<LocationFormValues>({
    resolver: zodResolver(locationSchema),
    defaultValues: {
      province: 'Western Province',
      district: '',
      city: '',
    },
  });

  const onSubmit = (values: LocationFormValues) => {
    onAddLocation(values.province, values.district, values.city);
    reset({ province: values.province, district: values.district, city: '' });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-foreground">Add Province / District / City</h2>
          <p className="text-xs text-muted-foreground">
            Keep District and City/Town strictly separate for accurate delivery routing and Excel
            import validation.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="grid gap-3 sm:grid-cols-4">
            <div>
              <Select {...register('province')} aria-label="Province">
                {provinces.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
              {errors.province && (
                <p className="mt-1 text-xs text-destructive">{errors.province.message}</p>
              )}
            </div>
            <div>
              <Input {...register('district')} placeholder="District (e.g., Kandy)" />
              {errors.district && (
                <p className="mt-1 text-xs text-destructive">{errors.district.message}</p>
              )}
            </div>
            <div>
              <Input {...register('city')} placeholder="City / Town (e.g., Peradeniya)" />
              {errors.city && <p className="mt-1 text-xs text-destructive">{errors.city.message}</p>}
            </div>
            <Button type="submit" className="h-9">
              <Plus className="h-4 w-4" />
              Add Location
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-brand" />
            <h2 className="text-base font-semibold text-foreground tabular-nums">
              Registered Locations ({visibleLocations.length})
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            <Select
              aria-label="Filter locations by province"
              value={filterProvince}
              onChange={(e) => {
                setFilterProvince(e.target.value);
                setFilterDistrict('');
              }}
              className="w-48"
            >
              <option value="">All Provinces</option>
              {provinces.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>

            <Select
              aria-label="Filter locations by district"
              value={filterDistrict}
              onChange={(e) => setFilterDistrict(e.target.value)}
              className="w-44"
            >
              <option value="">All Districts</option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-[440px] overflow-y-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                <tr>
                  <th className="px-4 py-3">Province</th>
                  <th className="px-4 py-3">District</th>
                  <th className="px-4 py-3">City / Town</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {visibleLocations.map((loc) => (
                  <tr key={loc.id} className="hover:bg-muted/50">
                    <td className="px-4 py-2.5 text-muted-foreground">{loc.province}</td>
                    <td className="px-4 py-2.5 font-medium text-foreground">{loc.district}</td>
                    <td className="px-4 py-2.5 text-foreground">{loc.city}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${
                          loc.isActive
                            ? 'border-success-border bg-success-soft text-success'
                            : 'border-border bg-muted text-muted-foreground'
                        }`}
                      >
                        {loc.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onToggleActive(loc.id)}
                      >
                        {loc.isActive ? 'Disable' : 'Enable'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

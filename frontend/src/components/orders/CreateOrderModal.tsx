import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { LocationEntry, OrderPriority, ProductRecord } from '@privateprofit/shared';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Input, Select, Textarea } from '@/components/ui/FormControls';
import { CreateOrderPayload } from '@/services/apiClient';

const createOrderFormSchema = z.object({
  orderId: z.string().trim().min(1, 'Order ID is required'),
  customerName: z.string().trim().min(2, 'Customer name is required'),
  phoneNumber: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{7,20}$/, 'Enter a valid phone number'),
  address: z.string().trim().min(3, 'Address is required'),
  province: z.string().trim().min(1, 'Province is required'),
  district: z.string().trim().min(1, 'District is required'),
  city: z.string().trim().min(1, 'City / Town is required'),
  product: z.string().trim().min(1, 'Product is required'),
  quantity: z.coerce.number().int().min(1, 'Minimum quantity is 1'),
  orderAmount: z.coerce.number().min(0, 'Amount cannot be negative'),
  notes: z.string().max(1000).optional(),
});

type FormValues = z.infer<typeof createOrderFormSchema>;

interface CreateOrderModalProps {
  open: boolean;
  onClose: () => void;
  locations: LocationEntry[];
  products?: ProductRecord[];
  defaultPriority: OrderPriority;
  onCreate: (payload: CreateOrderPayload) => Promise<void>;
}

export function CreateOrderModal({
  open,
  onClose,
  locations,
  products = [],
  defaultPriority,
  onCreate,
}: CreateOrderModalProps) {
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(createOrderFormSchema),
    defaultValues: {
      orderId: `TT-${Date.now().toString().slice(-6)}`,
      customerName: '',
      phoneNumber: '',
      address: '',
      province: '',
      district: '',
      city: '',
      product: '',
      quantity: 1,
      orderAmount: 0,
      notes: '',
    },
  });

  const activeLocations = locations.filter((l) => l.isActive);
  const selectedProvince = watch('province');
  const selectedDistrict = watch('district');

  const provinces = Array.from(new Set(activeLocations.map((l) => l.province))).sort();
  const districts = Array.from(
    new Set(
      activeLocations
        .filter((l) => !selectedProvince || l.province === selectedProvince)
        .map((l) => l.district),
    ),
  ).sort();
  const cities = Array.from(
    new Set(
      activeLocations
        .filter(
          (l) =>
            (!selectedProvince || l.province === selectedProvince) &&
            (!selectedDistrict || l.district === selectedDistrict),
        )
        .map((l) => l.city),
    ),
  ).sort();

  const submit = async (values: FormValues) => {
    await onCreate({ ...values, priority: defaultPriority });
    reset({
      orderId: `TT-${Date.now().toString().slice(-6)}`,
      customerName: '',
      phoneNumber: '',
      address: '',
      province: '',
      district: '',
      city: '',
      product: '',
      quantity: 1,
      orderAmount: 0,
      notes: '',
    });
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add Manual Order"
      description="Create a new order record in the local database."
    >
      <form onSubmit={handleSubmit((v) => void submit(v))} className="space-y-4">
        <div>
          <label className="text-xs font-medium text-muted-foreground">Order ID</label>
          <Input {...register('orderId')} className="mt-1 font-mono tabular-nums" />
          {errors.orderId && (
            <p className="mt-1 text-xs text-destructive">{errors.orderId.message}</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Customer Name</label>
            <Input {...register('customerName')} className="mt-1" />
            {errors.customerName && (
              <p className="mt-1 text-xs text-destructive">{errors.customerName.message}</p>
            )}
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Phone Number</label>
            <Input
              {...register('phoneNumber')}
              placeholder="0771234567"
              className="mt-1 font-mono tabular-nums"
            />
            {errors.phoneNumber && (
              <p className="mt-1 text-xs text-destructive">{errors.phoneNumber.message}</p>
            )}
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-muted-foreground">Delivery Address</label>
          <Input {...register('address')} className="mt-1" />
          {errors.address && (
            <p className="mt-1 text-xs text-destructive">{errors.address.message}</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Province</label>
            <Select
              {...register('province', {
                onChange: () => {
                  setValue('district', '');
                  setValue('city', '');
                },
              })}
              className="mt-1"
            >
              <option value="">Select Province</option>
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
            <label className="text-xs font-medium text-muted-foreground">District</label>
            <Select
              {...register('district', { onChange: () => setValue('city', '') })}
              className="mt-1"
            >
              <option value="">Select District</option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
            {errors.district && (
              <p className="mt-1 text-xs text-destructive">{errors.district.message}</p>
            )}
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">City / Town</label>
            <Select {...register('city')} className="mt-1">
              <option value="">Select City</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            {errors.city && (
              <p className="mt-1 text-xs text-destructive">{errors.city.message}</p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Product</label>
            {products.length > 0 ? (
              <Select {...register('product')} className="mt-1">
                <option value="">Select Product</option>
                {products.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name} (Stock: {p.stockQuantity})
                  </option>
                ))}
              </Select>
            ) : (
              <Input {...register('product')} className="mt-1" />
            )}
            {errors.product && (
              <p className="mt-1 text-xs text-destructive">{errors.product.message}</p>
            )}
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Quantity</label>
            <Input type="number" min={1} {...register('quantity')} className="mt-1 tabular-nums" />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Amount (LKR)</label>
            <Input
              type="number"
              step="0.01"
              {...register('orderAmount')}
              className="mt-1 tabular-nums"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-muted-foreground">Notes</label>
          <Textarea {...register('notes')} className="mt-1" />
        </div>

        <div className="flex justify-end gap-2 border-t border-border pt-4">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {isSubmitting ? 'Saving...' : 'Create Order'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

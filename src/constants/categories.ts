import { Category, SCHEMA_VERSION } from '@/types/models';

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'electronics',
    name: 'Electronics',
    icon: 'hardware-chip-outline',
    color: '#0052CC',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'mobile_phones',
    name: 'Mobile phones',
    icon: 'phone-portrait-outline',
    color: '#0EA5E9',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'computers',
    name: 'Computers',
    icon: 'laptop-outline',
    color: '#7E6A9E',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'home_appliances',
    name: 'Home appliances',
    icon: 'tv-outline',
    color: '#2E7D60',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'kitchen_appliances',
    name: 'Kitchen appliances',
    icon: 'cafe-outline',
    color: '#F59E0B',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'furniture',
    name: 'Furniture',
    icon: 'bed-outline',
    color: '#8B5CF6',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'clothing',
    name: 'Clothing',
    icon: 'shirt-outline',
    color: '#EC4899',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'automotive',
    name: 'Automotive',
    icon: 'car-outline',
    color: '#EF4444',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'accessories',
    name: 'Accessories',
    icon: 'watch-outline',
    color: '#14B8A6',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'medical_equipment',
    name: 'Medical equipment',
    icon: 'medkit-outline',
    color: '#F43F5E',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'other',
    name: 'Other',
    icon: 'cube-outline',
    color: '#64748B',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
  },
];

export function getCategoryById(categories: Category[], id?: string | null): Category {
  const found = categories.find((c) => c.id === id);
  if (found) return found;
  return DEFAULT_CATEGORIES[DEFAULT_CATEGORIES.length - 1]!;
}

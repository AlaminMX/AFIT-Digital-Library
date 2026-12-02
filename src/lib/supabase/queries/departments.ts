export type Department = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  display_order: number;
  color: string | null;
  icon: string | null;
  background_image_url: string | null;
  is_visible?: boolean;
};

export async function getDepartments(): Promise<Department[]> {
  const res = await fetch("/api/departments", { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load departments.");
  const { departments } = await res.json();
  return departments;
}

export async function getDepartmentBySlug(slug: string): Promise<Department | null> {
  const res = await fetch(`/api/departments/${encodeURIComponent(slug)}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Could not load department.");
  const { department } = await res.json();
  return department;
}

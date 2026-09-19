// --- SEED / DEFAULT DATA ---
// Used to bootstrap the local-disk JSON fallback files the first time the
// server runs, and as the in-memory fallback whenever Supabase is empty,
// unconfigured, or unreachable.

export const DEFAULT_DEPARTMENTS = [
  {
    id: "a7277b01-f5ea-4518-b88e-7bca3d187d47",
    name: "Artificial Intelligence",
    slug: "artificial-intelligence",
    description: "Advanced machine learning, neural architectures, cognitive systems, and autonomous robotics research collections.",
    display_order: 1,
    color: "#1d4ed8",
    icon: "code",
    background_image_url: "https://images.unsplash.com/photo-1555949963-ff9fe0c870eb?auto=format&fit=crop&w=1200&q=80",
    is_visible: true,
  },
  {
    id: "d935b748-d3f5-407d-8084-941986b7eac0",
    name: "Biotechnology",
    slug: "biotechnology",
    description: "Genetic engineering, molecular biology, bio-informatics, and biomedical laboratory literature.",
    display_order: 2,
    color: "#0d9488",
    icon: "atom",
    background_image_url: "https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=1200&q=80",
    is_visible: true,
  },
  {
    id: "07473254-4171-4ec2-92d1-2622905ce1b4",
    name: "Business Administration",
    slug: "business-administration",
    description: "Strategic management, entrepreneurship, organizational behavior, and military logistics administration.",
    display_order: 3,
    color: "#ea580c",
    icon: "briefcase",
    background_image_url: "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1200&q=80",
    is_visible: true,
  },
  {
    id: "e34bae0c-b535-4377-9a7c-24d5725a2c47",
    name: "Economics",
    slug: "economics",
    description: "Macroeconomic policy, defense economics, econometric modeling, and resource allocation studies.",
    display_order: 4,
    color: "#4f46e5",
    icon: "chart",
    background_image_url: "https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?auto=format&fit=crop&w=1200&q=80",
    is_visible: true,
  },
  {
    id: "78aef0da-d11b-4e5d-9e96-60bf4e17fe45",
    name: "Accounting",
    slug: "accounting",
    description: "Financial reporting, auditing, public sector finance, and fiscal compliance journals.",
    display_order: 5,
    color: "#ca8a04",
    icon: "calculator",
    background_image_url: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=1200&q=80",
    is_visible: true,
  },
  {
    id: "62fd95b9-9390-4613-ab9c-4a0a8a94be7f",
    name: "Civil Engineering",
    slug: "civil-engineering",
    description: "Structural engineering, geotechnics, airfield pavements, and heavy infrastructure research.",
    display_order: 6,
    color: "#0284c7",
    icon: "construction",
    background_image_url: "https://images.unsplash.com/photo-1541888946425-d0fbb18f192b?auto=format&fit=crop&w=1200&q=80",
    is_visible: true,
  },
  {
    id: "c4f2151d-8efd-4cac-80e9-585f51b29878",
    name: "Mechanical Engineering",
    slug: "mechanical-engineering",
    description: "Thermodynamics, fluid mechanics, machine design, and automotive propulsion systems.",
    display_order: 7,
    color: "#9333ea",
    icon: "circuit",
    background_image_url: "https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=1200&q=80",
    is_visible: true,
  },
  {
    id: "15a52a64-aab7-49a7-b504-5ca0b38a709e",
    name: "Aerospace Engineering",
    slug: "aerospace-engineering",
    description: "Aircraft design, aerodynamics, propulsion, avionics, and space flight dynamics monographs.",
    display_order: 8,
    color: "#2563eb",
    icon: "construction",
    background_image_url: "https://images.unsplash.com/photo-1541185933-ef5d8ed016c2?auto=format&fit=crop&w=1200&q=80",
    is_visible: true,
  },
  {
    id: "6e0a1d1b-660f-402c-8bb3-cc54230ccb21",
    name: "Electrical and Electronics Engineering",
    slug: "electrical-and-electronics-engineering",
    description: "Power systems, microelectronics, control engineering, and electrical machinery publications.",
    display_order: 9,
    color: "#d97706",
    icon: "circuit",
    background_image_url: "https://images.unsplash.com/photo-1473341304170-971dccb5ac1e?auto=format&fit=crop&w=1200&q=80",
    is_visible: true,
  },
  {
    id: "624da0ad-5f81-4269-85ec-4005eb32fc67",
    name: "Information Communication Engineering",
    slug: "information-communication-engineering",
    description: "Telecommunication networks, optical communications, radar signal processing, and wireless systems.",
    display_order: 10,
    color: "#059669",
    icon: "network",
    background_image_url: "https://images.unsplash.com/photo-1544717305-2782549b5136?auto=format&fit=crop&w=1200&q=80",
    is_visible: true,
  },
  {
    id: "a8efd28c-7a65-4780-8788-b5bb0536b8de",
    name: "Cybersecurity",
    slug: "cybersecurity",
    description: "Information assurance, cryptographic protocols, ethical hacking, and tactical network defense.",
    display_order: 11,
    color: "#dc2626",
    icon: "code",
    background_image_url: "https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=1200&q=80",
    is_visible: true,
  },
];

export const DEFAULT_BOOKS: Record<string, unknown>[] = [];

export const DEFAULT_JOURNALS: Record<string, unknown>[] = [];

export interface CarouselSlideRecord {
  id: string;
  title: string;
  description: string;
  image_url: string;
  cta_text?: string | null;
  cta_url?: string | null;
  display_order: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export const DEFAULT_SLIDES: CarouselSlideRecord[] = [
  {
    id: "c1000000-0000-4000-8000-000000000001",
    title: "Aeronautics & Defense Systems Archive",
    description: "Access over 15,000 peer-reviewed technical reports, propulsion research, and aerospace engineering papers.",
    image_url: "https://images.unsplash.com/photo-1517976487502-d5966a3d92fb?auto=format&fit=crop&w=1600&q=80",
    cta_text: "Explore Aerospace Papers",
    cta_url: "/departments/aerospace-engineering",
    display_order: 1,
    is_active: true,
    created_at: "2026-09-09T00:00:00.000Z",
    updated_at: "2026-09-09T00:00:00.000Z",
  },
  {
    id: "c1000000-0000-4000-8000-000000000002",
    title: "Artificial Intelligence & Autonomous Robotics",
    description: "Cutting-edge publications in autonomous control algorithms, cyber defence analytics, and computer vision systems.",
    image_url: "https://images.unsplash.com/photo-1507413245164-6160d8298b31?auto=format&fit=crop&w=1600&q=80",
    cta_text: "View AI Publications",
    cta_url: "/departments/artificial-intelligence",
    display_order: 2,
    is_active: true,
    created_at: "2026-09-09T00:00:00.000Z",
    updated_at: "2026-09-09T00:00:00.000Z",
  },
  {
    id: "c1000000-0000-4000-8000-000000000003",
    title: "National Defense Journal & Academic Proceedings",
    description: "Official periodicals and strategic military logistics studies published by accredited AFIT faculty boards.",
    image_url: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1600&q=80",
    cta_text: "Read Periodicals",
    cta_url: "/departments/cyber-security",
    display_order: 3,
    is_active: true,
    created_at: "2026-09-09T00:00:00.000Z",
    updated_at: "2026-09-09T00:00:00.000Z",
  },
];

export interface StatsResponse {
  totalStudents: string;
  academicResources: string;
  activeDepartments: string;
  researchCitations: string;
}

export const DEFAULT_STATS: StatsResponse = {
  totalStudents: "12,500+",
  academicResources: "45,000+",
  activeDepartments: "18+",
  researchCitations: "98%",
};

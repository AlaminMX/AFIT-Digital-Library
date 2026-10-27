# Academic Departments Loading Animation & State Experience

A polished, high-fidelity loading and transition experience for the AFIT Admin Panel's Academic Departments page. Replaces the premature empty-state banner with a responsive two-per-row skeleton card grid, smooth shimmer filtering transitions, and an inline search spinner.

### User Review & Critical Decisions

> [!IMPORTANT]
> The following user preferences were confirmed during clarification:
> - **Loading Animation Style**: Skeleton card grid precisely mimicking the two-per-row department cards (`min-h-[130px] sm:min-h-[150px]`, `rounded-2xl`, top border accent).
> - **Display Timing**:
>   1. Primary skeleton animation during initial data fetch and explicit refresh cycles.
>   2. Subtle shimmer transition during search/filter query changes.
>   3. Subtle inline spinner inside the search bar while typing or evaluating filters.
> - **Empty State Guard**: The "No departments match your filter" card is strictly deferred until fetching is fully settled and verified empty.

---

### 1. Overview & Core Concept

- **What It Does**: Eliminates the jarring flicker where the empty-state filter banner ("No departments match your filter...") displays before the backend department API responds. Displays an AFIT-themed, responsive skeleton card grid on initial load, adds a micro-loader inside the search bar, and smoothly transitions department cards during filtering.
- **Target Audience / Persona**: AFIT Academic Administrators and librarians managing departments, textbooks, and journal collections.
- **Key Value**: Provides immediate visual feedback that data is loading, reinforces the two-per-row department grid layout, and prevents false "no departments found" alerts.

---

### 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Initial Mount / Refresh**:
     - The user opens the Admin Dashboard or navigates to the Academic Departments tab.
     - While `fetchAdminDepartments()` is resolving, an animated 6-card skeleton grid (2 per row on all screen sizes) pulses gently with top accent border lines and placeholder title/action bars.
     - Once resolved, the real department cards smoothly fade in.
  2. **Live Filtering / Search**:
     - As the user types into the search input, a subtle spinning indicator appears on the right edge of the input.
     - React's concurrent transition (`useDeferredValue` / `useTransition`) maintains crisp responsiveness while department cards smoothly fade/shimmer to reflect filtered results.
  3. **Genuine Empty Filter**:
     - Only when `!isLoadingDepartments` and `filteredDepartments.length === 0` does the empty state banner appear, complete with the "Reset Filter" button.

- **Visual Identity & Theme**:
  - *Color Palette & Mood*: AFIT Air Force Navy (`#0A192F` / `hsl(var(--primary))`) with subdued zinc/slate skeleton pulses (`bg-muted/60` to `bg-muted/30`) and subtle top-border accent placeholders (`border-t-primary/30`, `border-t-blue-500/30`, `border-t-amber-500/30`).
  - *Geometry Delta*: Exactly $\le 2\text{px}$ delta relative to real cards — matching `rounded-2xl`, `p-5 sm:p-7`, `min-h-[130px] sm:min-h-[150px]`, `grid grid-cols-2 gap-3 sm:gap-6`.
  - *Zero AI-Slop Discipline*: Clean typographic dividers, unboxed metadata text, no garish candy pills or generic floating badges.

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1: Skeleton Card Grid vs. Single Spinner**
  - *Chosen Approach*: Two-per-row skeleton card grid matching real card dimensions.
  - *Why*: Reduces perceived latency and prevents layout shift (Cumulative Layout Shift = 0) since the grid structure is identical before and after data arrives.
  - *Alternatives Considered*: Centered spinning radar icon (causes layout jump when replaced by cards).

- **Decision 2: Asynchronous State Architecture**
  - *Chosen Approach*: Dedicated `isLoadingDepartments` boolean initialized to `true`, plus `useDeferredValue` for search queries.
  - *Why*: Decouples general admin authentication checking from department data readiness, and guarantees the empty state cannot render prematurely.

---

### 4. Technical Architecture & Data Strategy

```
┌─────────────────────────────────────────────────────────────────┐
│                    Admin Dashboard Mount                        │
│                                                                 │
│  ┌────────────────────────┐      ┌───────────────────────────┐  │
│  │ checkAdminSession()    │ ───> │ loadData()                │  │
│  │ (Session verification) │      │ isLoadingDepartments=true │  │
│  └────────────────────────┘      └─────────────┬─────────────┘  │
│                                                │                │
│                         ┌──────────────────────┴──────┐         │
│                         ▼                             ▼         │
│               [In-Flight Request]           [Fetch Resolved]    │
│                         │                             │         │
│                         ▼                             ▼         │
│            ┌────────────────────────┐   ┌─────────────────────┐ │
│            │ DepartmentSkeletonGrid │   │ Render Departments  │ │
│            │ (2-col pulsing cards)  │   │ isLoadingDept=false │ │
│            └────────────────────────┘   └──────────┬──────────┘ │
│                                                    │            │
│                       ┌────────────────────────────┴───────┐    │
│                       ▼                                    ▼    │
│             [Filtered Count > 0]                  [Count == 0]  │
│                       │                                    │    │
│                       ▼                                    ▼    │
│           ┌───────────────────────┐            ┌──────────────┐ │
│           │ Department Tile Grid  │            │ Empty Filter │ │
│           │ (Two cards per row)   │            │ Card         │ │
│           └───────────────────────┘            └──────────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

#### Component & State Modifications
1. **State Flags in `admin-dashboard-page.tsx`**:
   - `isLoadingDepartments`: Starts as `true`, toggled to `false` in `loadData()`'s `finally` block.
   - `isFiltering`: Derived or managed via deferred search query to display inline spinner inside the search bar.
2. **Skeleton Component (`DepartmentCardSkeleton`)**:
   - Renders 6 skeleton cards matching the 2-column mobile/desktop responsive layout.
   - Includes subtle top accent borders with `animate-pulse` shimmer.
3. **Empty State Guard**:
   - Updated condition: `{(!isLoadingDepartments && filteredDepartments.length === 0) && <EmptyFilterState />}`.

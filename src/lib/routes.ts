export const AppRoutes = {
  login: "/login",
  workspaceSetup: "/workspace-setup",
  beranda: "/beranda",
  bahan: "/bahan",
  ingredientCategories: "/bahan/kategori",
  ingredientCreate: "/bahan/baru",
  ingredientDetail: (id: string) => `/bahan/${id}`,
  ingredientEdit: (id: string) => `/bahan/${id}/edit`,
  resep: "/resep",
  productCreate: "/resep/menu/baru",
  productDetail: (id: string) => `/resep/menu/${id}`,
  productEdit: (id: string) => `/resep/menu/${id}/edit`,
  productRecipe: (id: string) => `/resep/menu/${id}/resep`,
  abc: "/abc",
  expenseCreate: "/abc/pengeluaran/baru",
  expenseDetail: (id: string) => `/abc/pengeluaran/${id}`,
  expenseEdit: (id: string) => `/abc/pengeluaran/${id}/edit`,
  expenseCategories: "/abc/pengeluaran/kategori",
  expenseCategoryDefaultAlloc: (id: string) =>
    `/abc/pengeluaran/kategori/${id}/alokasi`,
  expenseRecurring: "/abc/pengeluaran/rutin",
  activities: "/abc/aktivitas",
  resourceCosts: "/abc/sumber-daya",
  resourceCostCreate: "/abc/sumber-daya/baru",
  resourceCostEdit: (id: string) => `/abc/sumber-daya/${id}/edit`,
  resourceCostAllocate: (id: string) => `/abc/sumber-daya/${id}/alokasi`,
  activityCapacity: "/abc/kapasitas",
  productActivityUsage: "/abc/pemakaian",
  productionVolumes: "/abc/volume",
  laporan: "/laporan",
  team: "/pengguna",
  calculationDetail: (id: string) => `/laporan/riwayat/${id}`,
  hppCalculation: (productId?: string) =>
    productId
      ? `/hitung?productId=${encodeURIComponent(productId)}`
      : "/hitung",
  pricing: (productId?: string) =>
    productId
      ? `/hitung/harga?productId=${encodeURIComponent(productId)}`
      : "/hitung/harga",
} as const;

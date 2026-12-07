export interface MealPlan {
  day: string;
  breakfast: string[];
  lunch: string[];
  dinner: string[];
}

export interface SavedMenu {
  id?: string;
  startDate?: string;
  status?: string;
  uploadedAt: string;
  extractedData: MealPlan[];
}

export interface MenuFileItem {
  preview: string;
  base64: string;
  mimeType: string;
  name: string;
  isPdf: boolean;
}

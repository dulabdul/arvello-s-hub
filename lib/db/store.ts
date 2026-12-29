import { ProjectStatus, InvoiceStatus, ContractType } from "@/types/status";
import { InvoiceItem } from "@/lib/services/invoice/calculator";

export interface ClientData {
  id: string;
  name: string;
  company?: string | null;
  email: string | null;
  phone?: string | null;
  leadSource?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface ProjectData {
  id: string;
  clientId: string;
  clientName: string;
  clientCompany?: string | null;
  name: string;
  description?: string | null;
  status: ProjectStatus;
  contractType: ContractType;
  value: number;
  hourlyRate?: number | null;
  startDate?: string | null;
  deadline?: string | null;
  currency: string;
  isPublished?: boolean;
  publicSummary?: string | null;
  stack?: string[];
  caseStudy?: string | null;
  demoUrl?: string | null;
  repoUrl?: string | null;
  billedAmount?: number;
  paidAmount?: number;
  remainingAmount?: number;
  unbilledAmount?: number;
  overbilledAmount?: number;
  invoiceCount?: number;
  defaultInvoiceId?: string | null;
  createdAt: string;
}

export interface InvoiceData {
  id: string;
  number: string;
  clientId: string;
  clientName: string;
  clientCompany?: string | null;
  clientEmail: string | null;
  clientPhone?: string | null;
  projectId: string;
  projectName: string;
  items: InvoiceItem[];
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  currency: string;
  status: InvoiceStatus;
  dueDate: string;
  paidAt?: string | null;
  paidAmount?: number;
  remainingAmount?: number;
  paymentState?: "UNPAID" | "PARTIAL" | "PAID";
  overdue?: boolean;
  createdAt: string;
}

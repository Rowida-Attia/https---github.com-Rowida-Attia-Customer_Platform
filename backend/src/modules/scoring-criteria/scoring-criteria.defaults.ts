import { BusinessEntityType } from "@prisma/client";

export const WEIGHTABLE_METRIC_KEYS = [
  "totalRevenue",
  "successfulOpportunityRate",
  "partnershipDurationMonths",
  "strategicAlignment",
  "customerBudgetSize",
  "numberOfProductsInvolved",
  "growthOpportunities",
  "annualRenewalRate",
  "paymentCommitment",
  "productPortfolio",
] as const;

export type WeightableMetricKey = (typeof WEIGHTABLE_METRIC_KEYS)[number];

export function isWeightableMetricKey(key: string): key is WeightableMetricKey {
  return (WEIGHTABLE_METRIC_KEYS as readonly string[]).includes(key);
}

export type DefaultCriterion = {
  key: WeightableMetricKey;
  entityType: BusinessEntityType;
  label: string;
  weight: number;
  maxValue: number;
  unit: string;
  description: string;
  highThreshold: number;
  mediumThreshold: number;
};

export const DEFAULT_CRITERIA_BY_TYPE: Record<BusinessEntityType, DefaultCriterion[]> = {
  PARTNER: [
    {
      key: "totalRevenue",
      entityType: BusinessEntityType.PARTNER,
      label: "Financial Revenue",
      weight: 20,
      maxValue: 150,
      unit: "Million SAR",
      description: "Total joint revenue from products and projects in the current fiscal year.",
      highThreshold: 150,
      mediumThreshold: 10,
    },
    {
      key: "numberOfProductsInvolved",
      entityType: BusinessEntityType.PARTNER,
      label: "Number of Products Involved",
      weight: 20,
      maxValue: 8,
      unit: "Count",
      description: "Number of Elm products involved in this partnership.",
      highThreshold: 8,
      mediumThreshold: 3,
    },
    {
      key: "strategicAlignment",
      entityType: BusinessEntityType.PARTNER,
      label: "Client Business Alignment with Strategy",
      weight: 20,
      maxValue: 8,
      unit: "1–10",
      description: "How closely the client's business aligns with Elm strategy.",
      highThreshold: 8,
      mediumThreshold: 5,
    },
    {
      key: "partnershipDurationMonths",
      entityType: BusinessEntityType.PARTNER,
      label: "Partnership Duration",
      weight: 20,
      maxValue: 120,
      unit: "Months",
      description: "Months since the first official partnership agreement.",
      highThreshold: 120,
      mediumThreshold: 60,
    },
    {
      key: "growthOpportunities",
      entityType: BusinessEntityType.PARTNER,
      label: "Growth Opportunities",
      weight: 20,
      maxValue: 8,
      unit: "Count",
      description: "Potential expansion opportunities with this partner.",
      highThreshold: 8,
      mediumThreshold: 3,
    },
  ],
  CLIENT: [
    {
      key: "totalRevenue",
      entityType: BusinessEntityType.CLIENT,
      label: "Total Revenue",
      weight: 20,
      maxValue: 150,
      unit: "Million SAR",
      description: "Total revenue from this client in the current fiscal year.",
      highThreshold: 150,
      mediumThreshold: 10,
    },
    {
      key: "successfulOpportunityRate",
      entityType: BusinessEntityType.CLIENT,
      label: "Successful Opportunity Rate",
      weight: 20,
      maxValue: 80,
      unit: "%",
      description: "Share of opportunities with this partner that closed successfully.",
      highThreshold: 80,
      mediumThreshold: 40,
    },
    {
      key: "partnershipDurationMonths",
      entityType: BusinessEntityType.CLIENT,
      label: "Partnership Duration",
      weight: 20,
      maxValue: 120,
      unit: "Months",
      description: "Months since the first official partnership agreement.",
      highThreshold: 120,
      mediumThreshold: 60,
    },
    {
      key: "strategicAlignment",
      entityType: BusinessEntityType.CLIENT,
      label: "Strategic Alignment",
      weight: 20,
      maxValue: 8,
      unit: "1–10",
      description: "How closely the customer's business aligns with Elm strategy.",
      highThreshold: 8,
      mediumThreshold: 5,
    },
    {
      key: "customerBudgetSize",
      entityType: BusinessEntityType.CLIENT,
      label: "Client Budget Size",
      weight: 20,
      maxValue: 300,
      unit: "Million SAR",
      description: "Estimated customer budget available for joint opportunities.",
      highThreshold: 300,
      mediumThreshold: 100,
    },
  ],
  END_USER: [
    {
      key: "totalRevenue",
      entityType: BusinessEntityType.END_USER,
      label: "Financial Revenue",
      weight: 25,
      maxValue: 150,
      unit: "Million SAR",
      description: "Total joint revenue from products and projects in the current fiscal year.",
      highThreshold: 150,
      mediumThreshold: 10,
    },
    {
      key: "annualRenewalRate",
      entityType: BusinessEntityType.END_USER,
      label: "Annual Renewal Rate",
      weight: 25,
      maxValue: 100,
      unit: "%",
      description: "Share of contracts or licenses renewed in the current year.",
      highThreshold: 80,
      mediumThreshold: 40,
    },
    {
      key: "paymentCommitment",
      entityType: BusinessEntityType.END_USER,
      label: "Payment Commitment",
      weight: 25,
      maxValue: 100,
      unit: "%",
      description: "How reliably the end user meets payment commitments.",
      highThreshold: 80,
      mediumThreshold: 40,
    },
    {
      key: "productPortfolio",
      entityType: BusinessEntityType.END_USER,
      label: "Product Portfolio",
      weight: 25,
      maxValue: 8,
      unit: "Count",
      description: "Number of Elm products in the end user's active portfolio.",
      highThreshold: 8,
      mediumThreshold: 3,
    },
  ],
};

export const DEFAULT_CRITERIA = Object.values(DEFAULT_CRITERIA_BY_TYPE).flat();

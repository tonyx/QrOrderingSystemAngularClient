export type SelfOrderingMode = 'no' | 'cash-only' | 'cache-and-stripe' | 'only-stripe';

export interface RestaurantSubscription {
  subscriptionType?: {
    case?: string;
    fields?: unknown[];
    ending?: string;
  } | string;
  optStripeInfo?: {
    customerId?: string;
    subscriptionId?: string;
    optConnectAccountId?: string | null;
    priceId?: string;
  } | null;
  optPendingPaymentIntent?: {
    paymentIntentId?: string;
    duration?: unknown;
  } | null;
}

export interface SubscriptionSettingsConfig {
  monthlyFeeCents: number;
  monthlyFeeCurrency: string;
  discount3MonthsPercent: number;
  discount6MonthsPercent: number;
  discount12MonthsPercent: number;
  hasTestKeys?: boolean;
  hasLiveKeys?: boolean;
}

export interface CreateSubscriptionIntentRequest {
  durationDays: number;
  successUrl: string;
  cancelUrl: string;
  userId?: string | null;
  isSandbox?: boolean;
}

export interface CreateSubscriptionIntentResponse {
  checkoutUrl?: string;
  isRealStripe?: boolean;
}

export interface PaymentConfiguration {
  isStripeEnabled?: boolean;
  isCashOnly?: boolean;
  stripeAccountId?: string | null;
  currency?: string;
}

export interface StripeAccountStatus {
  isConnected: boolean;
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  stripeAccountId?: string | null;
  requirementsDue?: string[];
}

export interface SelfOrderingConfig {
  mode?: SelfOrderingMode;
  isNoSelfOrdering?: boolean;
  isCashOnlySelfOrdering?: boolean;
  isCacheAndStripeSelfOrdering?: boolean;
  isOnlyStripeSelfOrdering?: boolean;
  isEnabled?: boolean;
}

export interface StockInventorySettings {
  isUnavailable?: boolean;
  isEnabledOnlyLoad?: boolean;
  isEnabledWithAutonomousReplenishment?: boolean;
  isEnabledWithConsumptionTracking?: boolean;
  isDisabled?: boolean;
  inventoryId?: string | null;
}

export interface SasResponse {
  uploadUrl: string;
  publicUrl: string;
}

export interface VatDepartmentCodeAndRate {
  code: string;
  rate: number;
}

export interface TipHintItem {
  percentage: number;
  isDefault: boolean;
}

export interface Coordinates {
  latitude: number;
  longitude: number;
  radiusInMeters: number;
}

export interface GeoLocSettings {
  isEnabled: boolean;
  coordinates?: Coordinates | null;
}

export interface DeviceCoordinatesResult {
  success: boolean;
  latitude: number;
  longitude: number;
  accuracy: number;
  errorCode: number;
  errorMessage?: string | null;
}

export interface ExtraCatalogueSetting {
  isUnavailable: boolean;
  isEnabled: boolean;
  isDisabled: boolean;
  extraCatalogueId?: string | null;
}

export interface RestaurantItem {
  restaurantId: string;
  restaurantName: string;
  admin?: string;
  members?: string[];
  tablesCount?: number;
  tables?: Record<string, unknown> | unknown[];
  parsedTables?: TableModel[];
  hasActiveOrders?: boolean;
  seatingFee?: number;
  showTips?: boolean;
  tipsHints?: TipHintItem[];
  defaultVatDepartmentCodeAndRate?: VatDepartmentCodeAndRate;
  extraVatDepartmentCodeAndRate?: VatDepartmentCodeAndRate[];
  vatDepartmentCodeAndRates?: VatDepartmentCodeAndRate[];
  extraCatalogueSetting?: ExtraCatalogueSetting;
  currentMenuName?: string;
  otherAvailableMenus?: Array<[number, string]>;
  humanReviewed?: boolean;
  paymentConfig?: PaymentConfiguration;
  stripeStatus?: StripeAccountStatus | null;
  selfOrderingConfig?: SelfOrderingConfig;
  subscription?: RestaurantSubscription;
  isExpired?: boolean;
  stockInventorySettings?: StockInventorySettings;
  optCidrAddresses?: string | null;
  geoLocSettings?: GeoLocSettings | null;
  items?: import('./menu.models').MenuItemModel[];
  categoriesOrdering?: Record<number, string | null>;
  raw?: unknown;
}

export interface PaymentMethodBadgeInfo {
  isPayAtCounter: boolean;
  isPaidAtCounter: boolean;
  isPrepaidWithStripe: boolean;
  isPaidWithStripe: boolean;
  isCompedAsOmaggio: boolean;
  isLedgerRegistered?: boolean;
  paymentIntentId?: string | null;
  tipAmount?: number;
  label: string;
  icon?: string;
  title?: string;
}

export interface OrderItemModel {
  id?: string;
  dishName: string;
  comment?: string | null;
  status: string;
  isConfirmed: boolean;
  isPending: boolean;
  isDone: boolean;
  isDoneWithPayAndEventualVote?: boolean;
  isRejected: boolean;
  rejectionReason?: string | null;
  confirmedAt?: string | null;
  paymentMethod?: PaymentMethodBadgeInfo | null;
}

export interface AggregatedOrderItem {
  quantity: number;
  dishName: string;
  comment?: string | null;
  status: string;
  isConfirmed: boolean;
  isPending: boolean;
  isDone: boolean;
  isDoneWithPayAndEventualVote?: boolean;
  isRejected: boolean;
  rejectionReason?: string | null;
  confirmedAt?: string | null;
  paymentMethod?: PaymentMethodBadgeInfo | null;
  itemIds: string[];
}

export interface TableSessionModel {
  sessionId: string;
  items: OrderItemModel[];
  aggregatedItems: AggregatedOrderItem[];
  total: number;
  fiscalMetadata?: {
    isCodiceFiscale: boolean;
    isCodiceLotteria: boolean;
    value: string;
  } | null;
}

export type ReservationOverlap = 'yes' | 'no' | 'undetermined';

export interface ReservationModel {
  name: string;
  dateFrom: string; // Preserve exact ISO string from API for F# structural equality on DELETE
  dateTo?: string | null;
}

export interface TableModel {
  tableNumber: number;
  tableId: string;
  additionalInfo?: string | null;
  maxSessions: number;
  skipSeatFee: boolean;
  overwriteSelfOrderingConfig?: SelfOrderingConfig | null;
  hasActiveOrders: boolean;
  sessions: TableSessionModel[];
  reservations: ReservationModel[];
}

export interface SettlePayAtCounterItemSelectionDto {
  TableNum: number;
  TableId: string;
  SessionId: string;
  MenuItemName: string;
  IsGift: boolean;
  OverriddenUnitPrice?: number | null;
}

export interface ArbitraryPaymentGroupItemDto {
  SessionId?: string | null;
  Description: string;
  Quantity: number;
  UnitPrice: number;
  IsGift: boolean;
}

export interface CreatePaymentGroupDto {
  GroupId?: string;
  Name: string;
  Discount?: number | null;
  ItemSelections: SettlePayAtCounterItemSelectionDto[];
  CustomItems: ArbitraryPaymentGroupItemDto[];
}

export interface PublishPaymentGroupSetRequestDto {
  TableNum: number;
  TableId: string;
  IsFlexible: boolean;
  Groups: CreatePaymentGroupDto[];
  CommonItemSelections: SettlePayAtCounterItemSelectionDto[];
  CommonCustomItems: ArbitraryPaymentGroupItemDto[];
}

export interface PaymentGroupItemModel {
  sessionId: string;
  menuItemName: string;
  quantity: number;
  unitPrice: number;
  orderItemIds?: string[];
  isGift: boolean;
  isCommonShared: boolean;
  shareRatio: number;
  originalGroupId?: string | null;
  isCustom: boolean;
  total: number;
  nominalTotal: number;
}

export type PaymentGroupStatus = 'Pending' | 'InProgress' | 'Paid';

export interface FiscalMetadataModel {
  type: 'CodiceFiscale' | 'CodiceLotteria';
  code: string;
}

export interface PaymentGroupModel {
  groupId: string;
  name: string;
  items: PaymentGroupItemModel[];
  discount: number;
  status: PaymentGroupStatus;
  paymentIntentId?: string | null;
  paidAt?: string | null;
  fiscalMetadata?: FiscalMetadataModel | null;
  subtotal: number;
  totalAmount: number;
  giftTotal: number;
}

export type PaymentGroupSetStatus = 'Active' | 'Completed' | 'Cancelled';

export interface PaymentGroupSetModel {
  setId: string;
  restaurantId: string;
  tableNum: number;
  tableId: string;
  createdAt?: string;
  isFlexible: boolean;
  groups: PaymentGroupModel[];
  status?: PaymentGroupSetStatus;
  remainingAmount: number;
  isFullyPaid: boolean;
}


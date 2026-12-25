ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'refunded';
ALTER TYPE "PaymentTransactionType" ADD VALUE IF NOT EXISTS 'refund';

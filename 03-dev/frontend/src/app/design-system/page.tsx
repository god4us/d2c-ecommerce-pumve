"use client";

import { useState } from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { CartLineItem } from "@/components/cart/CartLineItem";
import { OrderSummaryPanel } from "@/components/cart/OrderSummaryPanel";
import { CuttingTag } from "@/components/catalog/CuttingTag";
import { ProductCard } from "@/components/catalog/ProductCard";
import { SizePill } from "@/components/catalog/SizePill";
import { DropQuotaMeter } from "@/components/drop/DropQuotaMeter";
import { FirstDropCountdown } from "@/components/drop/FirstDropCountdown";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { StickyMobileBar } from "@/components/layout/StickyMobileBar";
import { UnpaidOrderTopStrip } from "@/components/layout/UnpaidOrderTopStrip";
import { BiteshipTrackingStepper } from "@/components/order/BiteshipTrackingStepper";
import { OrderStatusBadge } from "@/components/order/OrderStatusBadge";
import { BiteshipAreaAutocomplete } from "@/components/ui/BiteshipAreaAutocomplete";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useOverlay } from "@/contexts/OverlayContext";
import { SEED_DROPS, SEED_PRODUCTS, SEED_TRACKING_MAP } from "@/mocks/seed";
import type { SizeCode } from "@/types/catalog";

const PREVIEW_DROP = SEED_DROPS[0];

export default function DesignSystemPreviewPage() {
  const { openOverlay } = useOverlay();
  const [selectedSize, setSelectedSize] = useState<SizeCode>("M");
  const [qty, setQty] = useState(1);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [selectedAreaName, setSelectedAreaName] = useState("");
  const [buttonLoading, setButtonLoading] = useState(false);

  const sampleProduct = SEED_PRODUCTS[0];
  const soldOutProduct = SEED_PRODUCTS[4];

  const handleSimulateSubmit = () => {
    setButtonLoading(true);
    setTimeout(() => setButtonLoading(false), 900);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-canvas)] pb-20 md:pb-0">
      <UnpaidOrderTopStrip />
      <Navbar activePath="/design-system" />

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--color-hairline)] pb-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
              STAGE 3 PHASE D1 // MASTER COMPONENT KIT (CMP-00 s.d. CMP-12)
            </p>
            <h1 className="font-display-hero mt-2 text-[var(--color-ink)]">
              PUMVE DESIGN SYSTEM SHOWCASE
            </h1>
          </div>
          <Link href="/">
            <Button variant="outline" size="compact">
              ← KEMBALI KE BERANDA
            </Button>
          </Link>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-8">
          {/* CMP-00 Brand Logos */}
          <section className="border border-[var(--color-hairline)] p-5">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
              CMP-00 // BRAND LOGO ASSETS (REAL PNG)
            </h2>
            <div className="mt-4 flex flex-wrap items-center gap-6">
              <div className="border border-[var(--color-hairline)] p-4">
                <BrandLogo variant="wordmark" placement="navbar" />
              </div>
              <div className="bg-[var(--color-nav-bg)] p-4">
                <BrandLogo variant="wordmark" placement="navbar" inverse />
              </div>
              <div className="border border-[var(--color-hairline)] p-4">
                <BrandLogo variant="stacked" placement="custom" />
              </div>
              <div className="border border-[var(--color-hairline)] p-4">
                <BrandLogo variant="capsule" placement="custom" />
              </div>
            </div>
          </section>

          {/* CMP-03 & CMP-04 Buttons, Inputs & Biteship Autocomplete */}
          <section className="grid grid-cols-1 gap-6 border border-[var(--color-hairline)] p-5 md:grid-cols-2">
            <div>
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                CMP-03 // ACTION BUTTONS &amp; DOUBLE-SUBMIT GUARD
              </h2>
              <div className="mt-4 flex flex-wrap gap-3">
                <Button variant="primary" isLoading={buttonLoading} onClick={handleSimulateSubmit}>
                  TAMBAH KE KERANJANG
                </Button>
                <Button variant="outline" onClick={() => openOverlay("OV01")}>
                  BUKA BAG (OV01)
                </Button>
                <Button variant="secondary" onClick={() => openOverlay("OV10")}>
                  SEARCH (OV10)
                </Button>
                <Button variant="danger" onClick={() => setDemoModalOpen(true)}>
                  BUKA MODAL (CMP-12)
                </Button>
              </div>

              <h3 className="mt-6 font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                CMP-06 // SIZE PILLS &amp; CUTTING TAGS
              </h3>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {sampleProduct.variants.map((v) => (
                  <SizePill
                    key={v.id}
                    size={v.size}
                    stockQty={v.stockQty}
                    selected={selectedSize === v.size}
                    onSelect={setSelectedSize}
                  />
                ))}
                <CuttingTag cuttingType="BOXY" inverted />
                <CuttingTag cuttingType="OVERSIZED" />
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                CMP-04 // FORM INPUT &amp; BITESHIP AUTOCOMPLETE (422 VALIDATION)
              </h2>
              <Input
                label="NOMOR WHATSAPP (CONTOH 422 ERROR)"
                defaultValue="0812-345"
                error="Format nomor WhatsApp tidak valid (10–15 digit)."
              />
              <BiteshipAreaAutocomplete
                valueText={selectedAreaName}
                onSelect={(area) => setSelectedAreaName(area.name)}
              />
            </div>
          </section>

          {/* CMP-05 ProductCard & CMP-07 Drop Modules */}
          <section className="grid grid-cols-1 gap-6 border border-[var(--color-hairline)] p-5 md:grid-cols-12">
            <div className="md:col-span-6">
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                CMP-05 // PRODUCT CARDS (3:4 PORTRAIT, ZERO WISHLIST/STARS)
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-4">
                <ProductCard product={sampleProduct} />
                <ProductCard product={soldOutProduct} />
              </div>
            </div>

            <div className="flex flex-col gap-4 md:col-span-6">
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                CMP-07 // COUNTDOWN &amp; 3-SLOT QUOTA METER
              </h2>
              <FirstDropCountdown
                targetAt={PREVIEW_DROP.endsAt}
                serverTime={PREVIEW_DROP.launchAt}
                inverted
              />
              <DropQuotaMeter maxQuota={3} remainingQuota={2} maxQtyPerUser={1} />

              <h2 className="mt-2 font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                CMP-08 // CART LINE &amp; ORDER SUMMARY (NO MANUAL VOUCHER)
              </h2>
              <div className="border border-[var(--color-hairline)] px-4">
                <CartLineItem
                  item={{
                    id: "preview-ci",
                    productId: sampleProduct.id,
                    productVariantId: sampleProduct.variants[1].id,
                    productName: sampleProduct.name,
                    productSlug: sampleProduct.slug,
                    imageUrl: sampleProduct.images[0].imageUrl,
                    cuttingType: sampleProduct.cuttingType,
                    size: "M",
                    colorName: "Jet Black",
                    skuCode: "PMV-PNT-BLK-M",
                    unitPrice: sampleProduct.basePrice,
                    weightGram: sampleProduct.weightGram,
                    quantity: qty,
                    stockQty: 18,
                    isFirstDropEligible: true,
                  }}
                  onUpdateQty={(_, next) => setQty(next)}
                  onRemove={() => setQty(1)}
                />
                <div className="pb-4">
                  <OrderSummaryPanel
                    subtotalAmount={sampleProduct.basePrice * qty}
                    discountAmount={Math.round(sampleProduct.basePrice * 0.5)}
                    shippingCost={15000}
                    totalWeightGram={sampleProduct.weightGram * qty}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* CMP-09 Order Status Badges & Biteship Tracking */}
          <section className="grid grid-cols-1 gap-6 border border-[var(--color-hairline)] p-5 md:grid-cols-2">
            <div>
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                CMP-09 // 6 ORDER STATUS BADGES (WCAG AA)
              </h2>
              <div className="mt-4 flex flex-wrap gap-2">
                <OrderStatusBadge status="PENDING_PAYMENT" />
                <OrderStatusBadge status="PAID" />
                <OrderStatusBadge status="PACKED" />
                <OrderStatusBadge status="SHIPPED" />
                <OrderStatusBadge status="DELIVERED" />
                <OrderStatusBadge status="CANCELLED" />
              </div>
            </div>

            <div>
              <h2 className="mb-3 font-mono text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ink-muted)]">
                CMP-09 // BITESHIP TRACKING STEPPER
              </h2>
              <BiteshipTrackingStepper
                tracking={{
                  orderCode: "PMV-20261215-0002",
                  courierCompany: "jne",
                  courierService: "reg",
                  trackingNumber: "JP8829104412",
                  status: "SHIPPED",
                  history: SEED_TRACKING_MAP["PMV-20261215-0002"],
                }}
              />
            </div>
          </section>
        </div>
      </main>

      <Footer />

      <StickyMobileBar>
        <Button variant="primary" fullWidth onClick={() => openOverlay("OV01")}>
          BUKA KERANJANG (CMP-10 STICKY BAR)
        </Button>
      </StickyMobileBar>

      <Modal
        isOpen={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
        title="CMP-12 // ACCESSIBLE MODAL TEST"
        subtitle="Mendukung tombol Escape dan klik di luar area."
      >
        <p className="text-sm text-[var(--color-ink-secondary)]">
          Komponen modal standar PUMVE memakai token overlay backdrop dan border tajam monokrom.
        </p>
        <div className="mt-5 flex justify-end">
          <Button variant="primary" onClick={() => setDemoModalOpen(false)}>
            TUTUP PREVIEW
          </Button>
        </div>
      </Modal>
    </div>
  );
}

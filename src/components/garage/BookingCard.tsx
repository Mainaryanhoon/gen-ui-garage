"use client";

import { Calendar, Check, Clock, MapPin, Wrench } from "lucide-react";
import { formatInr } from "@/lib/catalogue/builders";
import { BookingCardProps } from "@/lib/schemas/garage";

interface Props {
  data: BookingCardProps;
  financeSummary?: { downPaymentInr: number; monthlyEmiInr: number; tenureMonths: number };
  onSelectDealer: (dealerId: string) => void;
  onSelectDay: (day: "Saturday" | "Sunday") => void;
  onSelectSlot: (slot: string) => void;
  onConfirmBooking: () => void;
}

export function BookingCard({
  data,
  financeSummary,
  onSelectDealer,
  onSelectDay,
  onSelectSlot,
  onConfirmBooking,
}: Props) {
  const activeDealer =
    data.dealers.find((d) => d.id === data.selectedDealerId) ?? data.dealers[0];
  const slots = activeDealer?.slots[data.selectedDay] ?? [];
  const slotChosen = Boolean(data.selectedSlot);

  return (
    <section aria-labelledby="booking-heading" className="w-full border border-[#292929] bg-[#111111]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#272727] bg-[#151515] px-6 py-4">
        <div>
          <p className="re-eyebrow text-[#c2aa67]">
            {data.city} Test Ride Scheduling · Weekend Slots
          </p>
          <h2
            id="booking-heading"
            className="font-serif text-3xl font-normal tracking-tight text-[#f3f3f0]"
          >
            Book {data.bikeName} ({data.variantName})
          </h2>
        </div>
        <div className="flex items-center gap-2 border border-[#c2aa67] bg-[#35332d] px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest text-[#c2aa67]">
          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{data.city} Showrooms</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-12">
        {/* Dealers */}
        <div className="lg:col-span-6 space-y-3">
          <span className="block text-[11px] font-bold uppercase tracking-[0.2em] text-[#a3a3a3]">
            1. Choose {data.city} Dealer
          </span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {data.dealers.map((dealer) => {
              const active = dealer.id === data.selectedDealerId;
              return (
                <button
                  key={dealer.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectDealer(dealer.id)}
                  className={`flex flex-col items-start gap-1 border p-4 text-left transition-all duration-150 cursor-pointer ${
                    active
                      ? "border-[#c2aa67] bg-[#35332d] shadow-[0_0_0_1px_#35332d]"
                      : "border-[#2a2a2a] bg-[#0e0e0e] hover:border-[#52525b] hover:bg-[#131313]"
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="font-serif text-base leading-tight tracking-tight text-[#f3f3f0]">
                      {dealer.name}
                    </span>
                    {active && <Check className="h-4 w-4 text-[#c2aa67]" aria-hidden="true" />}
                  </div>
                  <span className="text-xs text-[#737373]">
                    {dealer.slots.Saturday.length} Sat · {dealer.slots.Sunday.length} Sun slots
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex items-start gap-3 border border-[#242424] bg-[#0d0d0d] p-4">
            <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-[#c2aa67]" aria-hidden="true" />
            <div className="text-xs space-y-1">
              <p className="font-bold uppercase tracking-wider text-[#c9c9c9]">
                Dealer Pre-Arrival Note
              </p>
              <p className="text-[#b3b3b3]">{data.prepSummary}</p>
            </div>
          </div>

          {financeSummary && (
            <div className="border border-[#242424] bg-[#0d0d0d] p-4 text-xs">
              <p className="font-bold uppercase tracking-wider text-[#c9c9c9]">
                Build & EMI (unchanged)
              </p>
              <p className="mt-1 font-mono text-[#e5e5e5]">
                {formatInr(financeSummary.downPaymentInr)} down ·{" "}
                {formatInr(financeSummary.monthlyEmiInr)}/mo over {financeSummary.tenureMonths}{" "}
                months
              </p>
            </div>
          )}
        </div>

        {/* Day + Time Slots + Confirm */}
        <div className="lg:col-span-6 flex flex-col justify-between space-y-5 border border-[#242424] bg-[#0d0d0d] p-5">
          <div className="space-y-4">
            <div>
              <span className="block text-[11px] font-bold uppercase tracking-[0.2em] text-[#a3a3a3] mb-2">
                2. Select Weekend Day
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {(["Saturday", "Sunday"] as const).map((day) => {
                  const active = data.selectedDay === day;
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectDay(day)}
                      className={`inline-flex items-center justify-center gap-2 border py-2.5 text-[11px] font-black uppercase tracking-widest transition-all cursor-pointer ${
                        active
                          ? "border-[#c2aa67] bg-[#c2aa67] text-[#0c0c0c]"
                          : "border-[#2a2a2a] bg-[#161616] text-[#c9c9c9] hover:border-[#c2aa67] hover:bg-[#1f1c12] hover:text-[#c2aa67]"
                      }`}
                    >
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{day}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-[11px] font-bold uppercase tracking-[0.2em] text-[#a3a3a3] mb-2">
                3. Select Time Slot ({activeDealer?.name})
              </span>
              <div
                className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                data-testid="booking-slot-pills"
              >
                {slots.map((slot) => {
                  const active = data.selectedSlot === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectSlot(slot)}
                      className={`inline-flex items-center justify-center gap-1.5 border px-3 py-2.5 font-mono text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? "border-[#d52820] bg-[#d52820] text-white"
                          : "border-[#2a2a2a] bg-[#161616] text-[#c9c9c9] hover:border-[#52525b] hover:bg-[#1a1a1a]"
                      }`}
                    >
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>{slot}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-[#262626] pt-4">
            <div className="flex items-center gap-3">
              <img
                src={data.imageUrl}
                alt={`${data.bikeName} ${data.variantName}`}
                className="h-14 w-20 object-contain"
              />
              <div className="text-xs">
                <p className="font-bold text-[#f5f5f5]">{activeDealer?.name}</p>
                <p className="font-mono text-[#c2aa67]">
                  {data.selectedDay}
                  {slotChosen ? ` · ${data.selectedSlot}` : " · pick a time"}
                </p>
              </div>
            </div>

            <button
              type="button"
              data-testid="confirm-booking-slot"
              disabled={!slotChosen}
              onClick={onConfirmBooking}
              className="bg-[#d52820] px-5 py-3 text-[11px] font-black uppercase tracking-widest text-white transition-colors enabled:hover:bg-[#c0241a] enabled:cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
            >
              Confirm Test Ride Slot
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

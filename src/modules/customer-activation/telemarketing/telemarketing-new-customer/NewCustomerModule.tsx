"use client";

import { NewCustomerForm } from "./components/new-customer-form";

/** Entry component for the new-customer lane: manual prospect entry. */
export function NewCustomerModule() {
  return (
    <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-5 p-2 sm:p-4">
      <NewCustomerForm />
    </div>
  );
}

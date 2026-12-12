import { ItemForm } from "../../ItemForm";

export default async function EditInventoryItemPage({ params }: PageProps<"/dashboard/inventory/[itemId]/edit">) {
  const { itemId } = await params;
  return <ItemForm itemId={itemId} />;
}

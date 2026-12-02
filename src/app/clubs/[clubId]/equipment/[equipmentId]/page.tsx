"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import {
  ArrowLeft,
  Info,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import { PageHeader, PageShell, PageSkeleton } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn, uploadOptimizedImages } from "@/lib/utils";
import {
  COMPONENT_TYPES,
  EQUIPMENT_STATUS_LABELS,
  type EquipmentStatus,
} from "@/lib/equipment-status";
import { ImageViewer } from "@/components/ui/image-viewer";
import {
  EquipmentHistoryTimeline,
  type EquipmentHistoryLog,
} from "../_components/EquipmentHistoryTimeline";

type EquipmentTab =
  | "details"
  | "maintenance"
  | "performance"
  | "history"
  | "components"
  | "files";

interface Equipment {
  id: string;
  name: string;
  type: string;
  type_name: string;
  type_icon: string;
  identifier: string | null;
  brand: string | null;
  model: string | null;
  workstation_id: string | null;
  workstation_name: string | null;
  workstation_zone: string | null;
  warranty_expires: string | null;
  last_cleaned_at: string | null;
  cleaning_interval_days?: number;
  is_active: boolean;
  notes: string | null;
  maintenance_enabled?: boolean;
  assigned_user_id?: string | null;
  open_issues_count?: number;
  status: EquipmentStatus;
  purchase_date?: string | null;
  purchase_price?: number | null;
  parent_equipment_id?: string | null;
  parent_equipment_name?: string | null;
  components?: Equipment[];
  photos?: string[];
}

interface EquipmentType {
  code: string;
  name_ru: string;
  icon: string;
}

interface Workstation {
  id: string;
  name: string;
  zone: string;
}

interface Employee {
  id: string;
  full_name: string;
  role?: string;
  is_active?: boolean;
  dismissed_at?: string | null;
}

export default function EquipmentDetailsPage() {
  const { clubId, equipmentId } = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const getInitialTab = (): EquipmentTab => {
    const tab = searchParams.get("tab");
    return tab === "maintenance" ||
      tab === "history" ||
      tab === "components" ||
      tab === "performance" ||
      tab === "files"
      ? tab
      : "details";
  };

  const [activeTab, setActiveTab] = useState<EquipmentTab>(getInitialTab());
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [types, setTypes] = useState<EquipmentType[]>([]);
  const [workstations, setWorkstations] = useState<Workstation[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [pcs, setPcs] = useState<Equipment[]>([]);
  const [history, setHistory] = useState<EquipmentHistoryLog[]>([]);
  const [performanceLogs, setPerformanceLogs] = useState<any[]>([]);
  const [performanceMetrics, setPerformanceMetrics] = useState<any[]>([]);
  const [historyPhotoViewer, setHistoryPhotoViewer] = useState<{
    images: string[];
    index: number;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isAddComponentDialogOpen, setIsAddComponentDialogOpen] =
    useState(false);
  const [availableComponents, setAvailableComponents] = useState<Equipment[]>(
    [],
  );
  const [isLinkingComponent, setIsLinkingComponent] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingPhoto(true);
    try {
      const [url] = await uploadOptimizedImages([file]);
      if (!url) throw new Error("Failed to upload photo");

      const newPhotos = [...(equipment?.photos || []), url];

      const updateRes = await fetch(
        `/api/clubs/${clubId}/equipment/${equipmentId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ photos: newPhotos }),
        },
      );

      if (updateRes.ok) {
        setEquipment((prev) => (prev ? { ...prev, photos: newPhotos } : prev));
      } else {
        alert("Ошибка при сохранении фото");
      }
    } catch (error) {
      console.error("Upload error:", error);
      alert("Ошибка при загрузке фото");
    } finally {
      setIsUploadingPhoto(false);
      // Reset input
      e.target.value = "";
    }
  };

  const handleDeletePhoto = async (photoUrl: string) => {
    if (!confirm("Удалить это фото?")) return;

    const newPhotos = (equipment?.photos || []).filter((p) => p !== photoUrl);

    try {
      const updateRes = await fetch(
        `/api/clubs/${clubId}/equipment/${equipmentId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ photos: newPhotos }),
        },
      );

      if (updateRes.ok) {
        setEquipment((prev) => (prev ? { ...prev, photos: newPhotos } : prev));
      } else {
        alert("Ошибка при удалении фото");
      }
    } catch (error) {
      console.error("Delete error:", error);
      alert("Ошибка при удалении фото");
    }
  };

  const [isAddPerformanceLogOpen, setIsAddPerformanceLogOpen] = useState(false);
  const [manualPerformanceData, setManualPerformanceData] = useState<
    Record<string, string>
  >({});
  const [manualPerformanceNotes, setManualPerformanceNotes] = useState("");
  const [isSubmittingPerformance, setIsSubmittingPerformance] = useState(false);

  useEffect(() => {
    setActiveTab(getInitialTab());
  }, [searchParams]);

  const fetchAvailableComponents = async () => {
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/equipment?status=STORAGE&limit=1000`,
        { cache: "no-store" },
      );
      const data = await res.json();
      if (res.ok) {
        const components = (data.equipment || []).filter(
          (e: Equipment) =>
            COMPONENT_TYPES.includes(e.type) && !e.parent_equipment_id,
        );
        setAvailableComponents(components);
      }
    } catch (error) {
      console.error("Error fetching available components:", error);
    }
  };

  const handleLinkComponent = async (componentIdToLink: string) => {
    setIsLinkingComponent(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/equipment/${componentIdToLink}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            parent_equipment_id: equipmentId,
            status: "ACTIVE",
            workstation_id: equipment?.workstation_id,
          }),
        },
      );

      if (res.ok) {
        setIsAddComponentDialogOpen(false);
        fetchPageData();
      } else {
        const data = await res.json();
        alert(data.error || "Ошибка при привязке детали");
      }
    } catch (error) {
      console.error("Error linking component:", error);
      alert("Ошибка сервера");
    } finally {
      setIsLinkingComponent(false);
    }
  };

  const fetchPageData = async () => {
    setIsLoading(true);
    try {
      const [equipmentRes, typesRes, workstationsRes, employeesRes, pcsRes] =
        await Promise.all([
          fetch(`/api/clubs/${clubId}/equipment/${equipmentId}`, {
            cache: "no-store",
          }),
          fetch(`/api/clubs/${clubId}/equipment-types?activeOnly=true`, {
            cache: "no-store",
          }),
          fetch(`/api/clubs/${clubId}/workstations`, { cache: "no-store" }),
          fetch(`/api/clubs/${clubId}/employees`, { cache: "no-store" }),
          fetch(`/api/clubs/${clubId}/equipment?type=PC&limit=1000`, {
            cache: "no-store",
          }),
        ]);

      if (!equipmentRes.ok) {
        setEquipment(null);
        return;
      }

      const [
        equipmentData,
        typesData,
        workstationsData,
        employeesData,
        pcsData,
      ] = await Promise.all([
        equipmentRes.json(),
        typesRes.json(),
        workstationsRes.json(),
        employeesRes.json(),
        pcsRes.json(),
      ]);

      setEquipment(equipmentData);
      setTypes(Array.isArray(typesData) ? typesData : []);
      setWorkstations(Array.isArray(workstationsData) ? workstationsData : []);
      setEmployees(
        Array.isArray(employeesData?.employees) ? employeesData.employees : [],
      );
      setPcs(Array.isArray(pcsData.equipment) ? pcsData.equipment : []);
    } catch (error) {
      console.error("Error loading equipment page:", error);
      setEquipment(null);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchHistory = async () => {
    setIsHistoryLoading(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/equipment/${equipmentId}/history`,
        { cache: "no-store" },
      );
      const data = await res.json();
      if (res.ok) {
        setHistory(Array.isArray(data) ? data : []);
      }
    } catch (error) {
      console.error("Error fetching equipment history:", error);
    } finally {
      setIsHistoryLoading(false);
    }
  };

  const fetchPerformanceLogs = async () => {
    try {
      const [logsRes, metricsRes] = await Promise.all([
        fetch(`/api/clubs/${clubId}/equipment/${equipmentId}/performance`, {
          cache: "no-store",
        }),
        fetch(
          `/api/clubs/${clubId}/equipment/performance/metrics?type=${equipment?.type}`,
          { cache: "no-store" },
        ),
      ]);

      if (logsRes.ok && metricsRes.ok) {
        const logs = await logsRes.json();
        const metrics = await metricsRes.json();
        setPerformanceLogs(logs);
        setPerformanceMetrics(metrics);
      }
    } catch (error) {
      console.error("Error fetching performance logs:", error);
    }
  };

  const handleAddManualPerformanceLog = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingPerformance(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/equipment/${equipmentId}/performance`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            metrics_data: manualPerformanceData,
            notes: manualPerformanceNotes,
          }),
        },
      );
      if (res.ok) {
        setIsAddPerformanceLogOpen(false);
        setManualPerformanceData({});
        setManualPerformanceNotes("");
        fetchPerformanceLogs();
      } else {
        const error = await res.json();
        alert(error.error || "Ошибка при сохранении");
      }
    } catch (err) {
      console.error(err);
      alert("Ошибка сети");
    } finally {
      setIsSubmittingPerformance(false);
    }
  };

  useEffect(() => {
    fetchPageData();
  }, [clubId, equipmentId]);


  useEffect(() => {
    const query =
      activeTab === "details" ? pathname : `${pathname}?tab=${activeTab}`;
    router.replace(query, { scroll: false });
  }, [activeTab, pathname, router]);

  useEffect(() => {
    if (activeTab === "history" && equipment?.id) {
      fetchHistory();
    }
    if (activeTab === "performance" && equipment?.id) {
      fetchPerformanceLogs();
    }
  }, [activeTab, equipment?.id]);

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!equipment?.name || !equipment?.type) return;

    setIsSaving(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/equipment/${equipment.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(equipment),
        },
      );

      if (res.ok) {
        const updated = await res.json();
        setEquipment((prev) => ({ ...prev, ...updated }));
        if (activeTab === "history") {
          fetchHistory();
        }
      } else {
        const errorData = await res.json().catch(() => ({}));
        alert(`Ошибка сохранения: ${errorData.error || res.statusText}`);
      }
    } catch (error) {
      console.error("Error saving equipment:", error);
      alert("Ошибка при сохранении оборудования");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!equipment?.id) return;
    if (!confirm(`Удалить "${equipment.name}"? Это действие нельзя отменить.`))
      return;

    setIsDeleting(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/equipment/${equipment.id}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        router.push(`/clubs/${clubId}/equipment/inventory`);
        router.refresh();
        return;
      }
      const data = await res.json().catch(() => null);
      alert(data?.error || "Не удалось удалить оборудование");
    } catch (error) {
      console.error("Error deleting equipment:", error);
      alert("Не удалось удалить оборудование");
    } finally {
      setIsDeleting(false);
    }
  };

  const openHistoryPhotoViewer = (images: string[], index: number) => {
    setHistoryPhotoViewer({ images, index });
  };

  const closeHistoryPhotoViewer = () => {
    setHistoryPhotoViewer(null);
  };

  const showNextHistoryPhoto = () => {
    setHistoryPhotoViewer((prev) => {
      if (!prev || prev.index >= prev.images.length - 1) return prev;
      return { ...prev, index: prev.index + 1 };
    });
  };

  const showPrevHistoryPhoto = () => {
    setHistoryPhotoViewer((prev) => {
      if (!prev || prev.index <= 0) return prev;
      return { ...prev, index: prev.index - 1 };
    });
  };

  if (isLoading) {
    return <PageSkeleton variant="detail" />;
  }

  if (!equipment) {
    return (
      <PageShell maxWidth="6xl">
        <div className="space-y-4">
          <Link
            href={`/clubs/${clubId}/equipment/inventory`}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Инвентаризация</span>
          </Link>
          <PageHeader
            title="Карточка оборудования"
            description="Оборудование не найдено или недоступно."
          />
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell maxWidth="6xl">
      <div className="space-y-6">
        <PageHeader
          title={equipment.name || "Карточка оборудования"}
          description={equipment.type_name || equipment.type}
          backHref={`/clubs/${clubId}/equipment/inventory`}
          backLabel="Инвентаризация"
          mobileActions={
            <>
              <Button
                form="equipment-page-form"
                type="submit"
                disabled={isSaving || isDeleting || activeTab === "history"}
                className="flex-1"
              >
                {isSaving ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-2 h-4 w-4" />
                )}
                Сохранить
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={isDeleting}
                className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                onClick={handleDelete}
              >
                {isDeleting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
              </Button>
            </>
          }
        >
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              router.push(
                `/clubs/${clubId}/equipment/inventory?action=new&clone_from=${equipment.id}`,
              );
            }}
          >
            <RefreshCw className="mr-2 h-4 w-4" />
            Дублировать
          </Button>
          <Button
            form="equipment-page-form"
            type="submit"
            disabled={isSaving || isDeleting || activeTab === "history"}
          >
            {isSaving ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Сохранить
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isDeleting}
            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            onClick={handleDelete}
          >
            {isDeleting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="mr-2 h-4 w-4" />
            )}
            Удалить
          </Button>
        </PageHeader>

        <Card className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-none">
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as EquipmentTab)}
            className="flex flex-col"
          >
            <div className="border-b border-slate-200 bg-[#FAFAFA] px-4 py-3 sm:px-6">
              <TabsList className="flex w-full overflow-x-auto no-scrollbar border border-slate-200 bg-white sm:w-auto">
                <TabsTrigger value="details">
                  <span className="sm:hidden">Основное</span>
                  <span className="hidden sm:inline">Основные данные</span>
                </TabsTrigger>
                <TabsTrigger value="maintenance">
                  <span className="sm:hidden">Сервис</span>
                  <span className="hidden sm:inline">Обслуживание</span>
                </TabsTrigger>
                {equipment.type === "PC" && (
                  <TabsTrigger value="performance">
                    Производительность
                  </TabsTrigger>
                )}
                <TabsTrigger value="history">История</TabsTrigger>
                {(equipment.type === "PC" ||
                  (equipment.components &&
                    equipment.components.length > 0)) && (
                  <TabsTrigger value="components">
                    Комплектующие
                    {equipment.components &&
                      equipment.components.length > 0 && (
                        <Badge
                          variant="secondary"
                          className="ml-2 h-5 min-w-5 justify-center px-1 text-[10px]"
                        >
                          {equipment.components.length}
                        </Badge>
                      )}
                  </TabsTrigger>
                )}
                <TabsTrigger value="files">
                  Файлы
                  {equipment.photos && equipment.photos.length > 0 && (
                    <Badge
                      variant="secondary"
                      className="ml-2 h-5 min-w-5 justify-center px-1 text-[10px]"
                    >
                      {equipment.photos.length}
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>
            </div>

            <div className="bg-card">
              <form
                id="equipment-page-form"
                onSubmit={handleSave}
                className="p-4 sm:p-6"
              >
                <TabsContent value="details" className="mt-0 space-y-6">
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    <div className="md:col-span-2 space-y-2">
                      <Label>
                        Название <span className="text-rose-500">*</span>
                      </Label>
                      <Input
                        placeholder="Название модели"
                        value={equipment.name || ""}
                        onChange={(e) =>
                          setEquipment((prev) =>
                            prev ? { ...prev, name: e.target.value } : prev,
                          )
                        }
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Тип</Label>
                      <Select
                        value={equipment.type}
                        onValueChange={(val) =>
                          setEquipment((prev) =>
                            prev ? { ...prev, type: val } : prev,
                          )
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Выберите тип" />
                        </SelectTrigger>
                        <SelectContent>
                          {types.map((t) => (
                            <SelectItem key={t.code} value={t.code}>
                              {t.name_ru}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Серийный номер / ID</Label>
                      <Input
                        placeholder="SN12345678"
                        value={equipment.identifier || ""}
                        onChange={(e) =>
                          setEquipment((prev) =>
                            prev
                              ? { ...prev, identifier: e.target.value }
                              : prev,
                          )
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Бренд</Label>
                      <Input
                        placeholder="Напр: ASUS, Logitech"
                        value={equipment.brand || ""}
                        onChange={(e) =>
                          setEquipment((prev) =>
                            prev ? { ...prev, brand: e.target.value } : prev,
                          )
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Модель</Label>
                      <Input
                        placeholder="Напр: G502 Hero"
                        value={equipment.model || ""}
                        onChange={(e) =>
                          setEquipment((prev) =>
                            prev ? { ...prev, model: e.target.value } : prev,
                          )
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Локация (Рабочее место)</Label>
                      <Select
                        value={equipment.workstation_id || "unassigned"}
                        onValueChange={(val) =>
                          setEquipment((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  workstation_id:
                                    val === "unassigned" ? null : val,
                                }
                              : prev,
                          )
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Склад" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="unassigned">
                            Склад (Не назначено)
                          </SelectItem>
                          {workstations.map((w) => (
                            <SelectItem key={w.id} value={w.id}>
                              {w.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Статус оборудования</Label>
                      <Select
                        value={equipment.status}
                        onValueChange={(val: EquipmentStatus) =>
                          setEquipment((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  status: val,
                                  is_active: val !== "WRITTEN_OFF",
                                }
                              : prev,
                          )
                        }
                      >
                        <SelectTrigger className="bg-muted">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ACTIVE">
                            {EQUIPMENT_STATUS_LABELS.ACTIVE}
                          </SelectItem>
                          <SelectItem value="STORAGE">
                            {EQUIPMENT_STATUS_LABELS.STORAGE}
                          </SelectItem>
                          <SelectItem value="REPAIR">
                            {EQUIPMENT_STATUS_LABELS.REPAIR}
                          </SelectItem>
                          <SelectItem value="WRITTEN_OFF">
                            {EQUIPMENT_STATUS_LABELS.WRITTEN_OFF}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {equipment.type !== "PC" && (
                      <div className="space-y-2">
                        <Label>Родительский ПК (Системный блок)</Label>
                        <Select
                          value={equipment.parent_equipment_id || "none"}
                          onValueChange={(val) =>
                            setEquipment((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    parent_equipment_id:
                                      val === "none" ? null : val,
                                  }
                                : prev,
                            )
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Не привязано" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Не привязано</SelectItem>
                            {pcs
                              .filter((p) => p.id !== equipment.id)
                              .map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.name}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>

                  <Separator />

                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    <div className="space-y-2">
                      <Label>Дата покупки</Label>
                      <Input
                        type="date"
                        value={equipment.purchase_date || ""}
                        onChange={(e) =>
                          setEquipment((prev) =>
                            prev
                              ? { ...prev, purchase_date: e.target.value }
                              : prev,
                          )
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Срок гарантии до</Label>
                      <Input
                        type="date"
                        value={equipment.warranty_expires || ""}
                        onChange={(e) =>
                          setEquipment((prev) =>
                            prev
                              ? { ...prev, warranty_expires: e.target.value }
                              : prev,
                          )
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Цена (₽)</Label>
                      <Input
                        type="number"
                        placeholder="0"
                        value={equipment.purchase_price || ""}
                        onChange={(e) =>
                          setEquipment((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  purchase_price: e.target.value
                                    ? Number(e.target.value)
                                    : null,
                                }
                              : prev,
                          )
                        }
                      />
                    </div>
                    <div className="md:col-span-2 space-y-2">
                      <Label>Заметки / Примечания</Label>
                      <Textarea
                        placeholder="Любая дополнительная информация..."
                        className="resize-none"
                        value={equipment.notes || ""}
                        onChange={(e) =>
                          setEquipment((prev) =>
                            prev ? { ...prev, notes: e.target.value } : prev,
                          )
                        }
                      />
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="components" className="mt-0 space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-semibold">
                        Комплектующие системного блока
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        Список деталей, установленных в этот системный блок.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => {
                        setIsAddComponentDialogOpen(true);
                        fetchAvailableComponents();
                      }}
                    >
                      Добавить деталь
                    </Button>
                  </div>

                  {!equipment.components ||
                  equipment.components.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed bg-muted py-12 text-center">
                      <h4 className="font-medium text-foreground">
                        Нет комплектующих
                      </h4>
                      <p className="mt-1 max-w-70 text-sm text-muted-foreground">
                        Вы можете привязать процессоры, видеокарты и другие
                        детали к этому системному блоку.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {equipment.components.map((component) => (
                        <Card
                          key={component.id}
                          className="group overflow-hidden transition-all hover:border-slate-300"
                        >
                          <CardContent className="p-4">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h5 className="line-clamp-1 font-semibold text-foreground group-hover:text-primary">
                                  {component.name}
                                </h5>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  {component.type_name}
                                </p>
                              </div>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "shrink-0 text-[10px] font-semibold",
                                  component.status === "ACTIVE" &&
                                    "border-emerald-200 bg-emerald-50 text-emerald-700",
                                  component.status === "REPAIR" &&
                                    "border-rose-200 bg-rose-50 text-rose-700",
                                  component.status === "STORAGE" &&
                                    "border-blue-200 bg-blue-50 text-blue-700",
                                  component.status === "WRITTEN_OFF" &&
                                    "border-slate-200 bg-slate-50 text-slate-700",
                                )}
                              >
                                {EQUIPMENT_STATUS_LABELS[component.status]}
                              </Badge>
                            </div>

                            <div className="mt-4 flex flex-wrap gap-2">
                              {component.brand && (
                                <Badge
                                  variant="secondary"
                                  className="h-5 px-1.5 text-[10px]"
                                >
                                  {component.brand}
                                </Badge>
                              )}
                              {Number(component.open_issues_count) > 0 && (
                                <Badge
                                  variant="destructive"
                                  className="h-5 px-1.5 text-[10px]"
                                >
                                  Инциденты: {component.open_issues_count}
                                </Badge>
                              )}
                              {(() => {
                                if (component.maintenance_enabled === false || !component.cleaning_interval_days) {
                                  return null;
                                }
                                if (!component.last_cleaned_at) {
                                  return (
                                    <Badge variant="outline" className="h-5 px-1.5 text-[10px] border-amber-200 bg-amber-50 text-amber-700">
                                      Не обслуживалось
                                    </Badge>
                                  );
                                }
                                const last = new Date(component.last_cleaned_at);
                                const next = new Date(last.getTime() + component.cleaning_interval_days * 24 * 60 * 60 * 1000);
                                const diffDays = Math.ceil((next.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
                                if (diffDays < 0) {
                                  return (
                                    <Badge variant="outline" className="h-5 px-1.5 text-[10px] border-red-200 bg-red-50 text-red-700">
                                      Просрочено: {Math.abs(diffDays)} дн.
                                    </Badge>
                                  );
                                }
                                return (
                                  <Badge variant="outline" className="h-5 px-1.5 text-[10px] border-emerald-200 bg-emerald-50 text-emerald-700">
                                    Обслуживание: через {diffDays} дн.
                                  </Badge>
                                );
                              })()}
                            </div>

                            <div className="mt-4 flex gap-2 pt-2">
                              <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="h-8 w-full text-xs"
                              >
                                <Link
                                  href={`/clubs/${clubId}/equipment/${component.id}`}
                                >
                                  Детали
                                </Link>
                              </Button>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="maintenance" className="mt-0 space-y-6">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between rounded-xl border p-4">
                      <div className="space-y-0.5">
                        <Label className="text-base font-bold">
                          Обслуживание
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Включает напоминания о необходимости чистки
                        </p>
                      </div>
                      <Switch
                        checked={equipment.maintenance_enabled}
                        onCheckedChange={(val) =>
                          setEquipment((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  maintenance_enabled: val,
                                  assigned_user_id: val
                                    ? prev.assigned_user_id
                                    : null,
                                }
                              : prev,
                          )
                        }
                      />
                    </div>

                    {equipment.maintenance_enabled && (
                      <div className="space-y-4 rounded-xl border border-border bg-muted p-4">
                        <div className="space-y-2">
                          <Label>Интервал обслуживания</Label>
                          <div className="rounded-xl border bg-card px-4 py-3">
                            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                              <div>
                                <p className="text-sm font-medium text-foreground">
                                  {`${equipment.cleaning_interval_days ?? 30} дн.`}
                                </p>
                                <p className="text-[10px] text-muted-foreground">
                                  Интервал задаётся в стандартах обслуживания по
                                  типу оборудования.
                                </p>
                              </div>
                              <Link
                                href={`/clubs/${clubId}/equipment/settings`}
                                className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
                              >
                                Открыть настройки
                              </Link>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {equipment.last_cleaned_at && (
                      <div className="flex items-center justify-between rounded-xl border bg-muted p-4">
                        <span className="text-sm font-medium">
                          Последнее обслуживание
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {new Date(
                            equipment.last_cleaned_at,
                          ).toLocaleDateString("ru-RU")}
                        </span>
                      </div>
                    )}

                    <Separator className="my-6" />

                    <div className="space-y-4">
                      <div className="space-y-1">
                        <Label className="text-base font-bold">
                          Разовые поручения
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Назначить внеплановую проверку или обслуживание
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-3">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-10 border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800"
                          onClick={async () => {
                            if (
                              !confirm(
                                "Создать задачу на проверку производительности?",
                              )
                            )
                              return;
                            try {
                              const res = await fetch(
                                `/api/clubs/${clubId}/equipment/maintenance`,
                                {
                                  method: "POST",
                                  headers: {
                                    "Content-Type": "application/json",
                                  },
                                  body: JSON.stringify({
                                    equipment_ids: [equipment.id],
                                    task_type: "PERFORMANCE_CHECK",
                                    date_from: new Date()
                                      .toISOString()
                                      .split("T")[0],
                                    date_to: new Date()
                                      .toISOString()
                                      .split("T")[0],
                                  }),
                                },
                              );
                              if (res.ok) {
                                alert(
                                  "Задача создана и появится в списке сотрудника",
                                );
                              } else {
                                alert("Ошибка при создании задачи");
                              }
                            } catch (e) {
                              console.error(e);
                              alert("Ошибка сети");
                            }
                          }}
                        >
                          Проверка производительности
                        </Button>
                      </div>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="performance" className="mt-0 space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-semibold">
                        История замеров производительности
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        Результаты проверок системного блока.
                      </p>
                    </div>
                    {performanceMetrics.length > 0 && (
                      <Button
                        size="sm"
                        onClick={() => setIsAddPerformanceLogOpen(true)}
                        type="button"
                        variant="outline"
                      >
                        Добавить замер
                      </Button>
                    )}
                  </div>

                  {performanceLogs.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed bg-muted py-12 text-center">
                      <p className="text-sm text-muted-foreground">
                        Замеров пока не проводилось
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead>
                          <tr className="border-b">
                            <th className="pb-3 font-semibold text-muted-foreground">
                              Дата
                            </th>
                            <th className="pb-3 font-semibold text-muted-foreground">
                              Сотрудник
                            </th>
                            {performanceMetrics.map((m) => (
                              <th
                                key={m.id}
                                className="pb-3 font-semibold text-muted-foreground text-center"
                              >
                                {m.name} {m.unit ? `(${m.unit})` : ""}
                              </th>
                            ))}
                            <th className="pb-3 font-semibold text-muted-foreground">
                              Заметки
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {performanceLogs.map((log) => (
                            <tr
                              key={log.id}
                              className="group hover:bg-muted/50 transition-colors"
                            >
                              <td className="py-4 whitespace-nowrap">
                                <div className="font-medium">
                                  {new Date(log.recorded_at).toLocaleDateString(
                                    "ru-RU",
                                  )}
                                </div>
                                <div className="text-[10px] text-muted-foreground">
                                  {new Date(log.recorded_at).toLocaleTimeString(
                                    "ru-RU",
                                    { hour: "2-digit", minute: "2-digit" },
                                  )}
                                </div>
                              </td>
                              <td className="py-4">
                                <div className="text-xs font-semibold">
                                  {log.recorder_name || "Система"}
                                </div>
                              </td>
                              {performanceMetrics.map((m) => (
                                <td key={m.id} className="py-4 text-center">
                                  <Badge
                                    variant="outline"
                                    className="bg-emerald-50 text-emerald-700 border-emerald-100 font-mono"
                                  >
                                    {log.metrics_data[m.id] || "—"}
                                  </Badge>
                                </td>
                              ))}
                              <td
                                className="py-4 text-xs text-muted-foreground max-w-50 truncate"
                                title={log.notes}
                              >
                                {log.notes || "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="history" className="mt-0">
                  <EquipmentHistoryTimeline
                    title="История событий"
                    description="Перемещения, обслуживание и инциденты по этому оборудованию."
                    history={history}
                    isLoading={isHistoryLoading}
                    onOpenPhotos={openHistoryPhotoViewer}
                  />
                </TabsContent>

                <TabsContent value="files" className="mt-0 space-y-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-semibold">
                        Файлы и фотографии
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        Фотографии оборудования для инвентаризации и контроля
                        состояния.
                      </p>
                    </div>
                    <div className="relative">
                      <input
                        type="file"
                        accept="image/*"
                        className="absolute inset-0 cursor-pointer opacity-0"
                        onChange={handleUploadPhoto}
                        disabled={isUploadingPhoto}
                      />
                      <Button
                        size="sm"
                        disabled={isUploadingPhoto}
                        type="button"
                      >
                        {isUploadingPhoto ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Plus className="mr-2 h-4 w-4" />
                        )}
                        Добавить фото
                      </Button>
                    </div>
                  </div>

                  {!equipment.photos || equipment.photos.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed bg-muted py-12 text-center">
                      <Info className="mb-3 h-8 w-8 text-muted-foreground/40" />
                      <h4 className="font-medium text-foreground">
                        Нет фотографий
                      </h4>
                      <p className="mt-1 max-w-70 text-sm text-muted-foreground">
                        Вы можете загрузить фотографии этого оборудования здесь.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                      {equipment.photos.map((photo, index) => (
                        <div
                          key={`equipment-photo-${index}`}
                          className="group relative aspect-square overflow-hidden rounded-xl border bg-muted"
                        >
                          <img
                            src={photo}
                            alt={`Фото оборудования ${index + 1}`}
                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          />
                          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                            <Button
                              type="button"
                              size="icon"
                              variant="secondary"
                              className="h-9 w-9 rounded-full"
                              title="Открыть"
                              onClick={() =>
                                openHistoryPhotoViewer(
                                  equipment.photos || [],
                                  index,
                                )
                              }
                            >
                              <Info className="h-4 w-4" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="destructive"
                              className="h-9 w-9 rounded-full"
                              title="Удалить"
                              onClick={() => handleDeletePhoto(photo)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </TabsContent>
              </form>
            </div>
          </Tabs>
        </Card>
      </div>

      {/* Manual Performance Log Dialog */}
      <Dialog
        open={isAddPerformanceLogOpen}
        onOpenChange={setIsAddPerformanceLogOpen}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Добавить замер производительности</DialogTitle>
            <DialogDescription>
              Внесите результаты тестов вручную для этого оборудования.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleAddManualPerformanceLog}
            className="space-y-4 pt-4"
          >
            <div className="space-y-4">
              {performanceMetrics.map((metric) => (
                <div key={metric.id} className="space-y-2">
                  <Label htmlFor={metric.id}>
                    {metric.name} {metric.unit ? `(${metric.unit})` : ""}
                  </Label>
                  <Input
                    id={metric.id}
                    value={manualPerformanceData[metric.id] || ""}
                    onChange={(e) =>
                      setManualPerformanceData((prev) => ({
                        ...prev,
                        [metric.id]: e.target.value,
                      }))
                    }
                    placeholder={`Введите значение...`}
                  />
                </div>
              ))}

              <div className="space-y-2">
                <Label htmlFor="perf_notes">Заметки (необязательно)</Label>
                <Textarea
                  id="perf_notes"
                  value={manualPerformanceNotes}
                  onChange={(e) => setManualPerformanceNotes(e.target.value)}
                  placeholder="Дополнительная информация о результатах тестов..."
                  className="resize-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsAddPerformanceLogOpen(false)}
              >
                Отмена
              </Button>
              <Button type="submit" disabled={isSubmittingPerformance}>
                {isSubmittingPerformance && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                <Save className="mr-2 h-4 w-4" />
                Сохранить
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ImageViewer
        isOpen={Boolean(historyPhotoViewer)}
        onClose={closeHistoryPhotoViewer}
        src={historyPhotoViewer?.images[historyPhotoViewer.index] || ""}
        alt="Фото оборудования"
        images={historyPhotoViewer?.images}
        onNext={showNextHistoryPhoto}
        onPrev={showPrevHistoryPhoto}
        hasNext={
          Boolean(historyPhotoViewer) &&
          historyPhotoViewer!.index < historyPhotoViewer!.images.length - 1
        }
        hasPrev={Boolean(historyPhotoViewer) && historyPhotoViewer!.index > 0}
      />

      {/* Add Component Dialog */}
      <Dialog
        open={isAddComponentDialogOpen}
        onOpenChange={setIsAddComponentDialogOpen}
      >
        <DialogContent className="max-w-2xl overflow-hidden p-0">
          <DialogHeader className="p-6 pb-2">
            <DialogTitle>Добавить комплектующее</DialogTitle>
            <DialogDescription>
              Выберите деталь из тех, что сейчас на складе, или создайте новую
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col h-[500px]">
            <div className="flex-1 overflow-y-auto p-6 pt-2">
              <div className="space-y-3">
                {availableComponents.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
                    <Layers className="mb-2 h-8 w-8 opacity-20" />
                    <p>На складе нет свободных деталей</p>
                  </div>
                ) : (
                  availableComponents.map((comp) => (
                    <div
                      key={comp.id}
                      className="flex items-center justify-between rounded-xl border p-4 transition-colors hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <p className="font-medium truncate">{comp.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {comp.type_name} • {comp.identifier || "Без SN"}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => handleLinkComponent(comp.id)}
                        disabled={isLinkingComponent}
                      >
                        {isLinkingComponent ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          "Выбрать"
                        )}
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="border-t bg-slate-50 p-6 flex justify-between items-center">
              <Button
                variant="ghost"
                onClick={() => setIsAddComponentDialogOpen(false)}
              >
                Отмена
              </Button>
              <Button asChild className="bg-slate-900 hover:bg-slate-800">
                <Link
                  href={`/clubs/${clubId}/equipment/inventory?action=new&parent_id=${equipment?.id}`}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Создать новую деталь
                </Link>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}

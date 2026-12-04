"use client";

import { useEffect, useState } from "react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ImageViewer } from "@/components/ui/image-viewer";
import { PageShell, PageHeader, PillTabs } from "@/components/layout/PageShell";

import { useEquipmentTasks } from "./_hooks/useEquipmentTasks";
import { useChecklists } from "./_hooks/useChecklists";
import { useShifts } from "./_hooks/useShifts";
import { useHandovers } from "./_hooks/useHandovers";

import { EquipmentTab } from "./_components/EquipmentTab";
import { ChecklistsTab } from "./_components/ChecklistsTab";
import { ShiftsTab } from "./_components/ShiftsTab";
import { HandoversTab } from "./_components/HandoversTab";

export default function ChecklistsPage({
  params,
  searchParams,
}: {
  params: Promise<{ clubId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [clubId, setClubId] = useState("");
  const [activeTab, setActiveTab] = useState("equipment");

  // Custom hooks
  const equipment = useEquipmentTasks(clubId);
  const checklists = useChecklists(clubId);
  const shifts = useShifts(clubId);
  const handovers = useHandovers(clubId);

  useEffect(() => {
    Promise.all([params, searchParams]).then(([p, sp]) => {
      setClubId(p.clubId);
      if (
        sp.tab === "equipment" ||
        sp.tab === "checklists" ||
        sp.tab === "shifts" ||
        sp.tab === "handovers"
      ) {
        setActiveTab(sp.tab);
      }
    });
  }, [params, searchParams]);

  const handleTabChange = (value: string) => {
    setActiveTab(value);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", value);
    window.history.pushState({}, "", url.toString());
  };

  const handleViewEvaluation = (evaluationId: number) => {
    window.location.href = `/clubs/${clubId}/reviews/${evaluationId}`;
  };

  const pendingTasks = equipment.tasks.length;
  const pendingEvaluations = checklists.pendingEvaluations;
  const pendingShifts = shifts.pendingShifts;
  const pendingHandovers = handovers.pendingHandovers;

  const mainTabs = [
    {
      value: "equipment",
      label: "Оборудование",
      count: pendingTasks > 0 ? pendingTasks : undefined,
    },
    {
      value: "checklists",
      label: "Чеклисты",
      count: pendingEvaluations > 0 ? pendingEvaluations : undefined,
    },
    {
      value: "shifts",
      label: "Смены",
      count: pendingShifts > 0 ? pendingShifts : undefined,
    },
    {
      value: "handovers",
      label: "Передача склада",
      count: pendingHandovers > 0 ? pendingHandovers : undefined,
    },
  ];

  return (
    <PageShell maxWidth="6xl">
      <div className="space-y-6 pb-20 sm:pb-10">
        <PageHeader
          title="Центр проверок"
          description="Единый центр контроля качества, смен и передачи склада"
        />

        {/* Main tabs */}
        <Tabs
          defaultValue="equipment"
          value={activeTab}
          onValueChange={handleTabChange}
          className="w-full space-y-6"
        >
          <PillTabs
            items={mainTabs}
            value={activeTab}
            onChange={handleTabChange}
          />

          {/* Equipment Tab */}
          <TabsContent value="equipment">
            <EquipmentTab clubId={clubId} {...equipment} />
          </TabsContent>

          {/* Checklists Tab */}
          <TabsContent value="checklists">
            <ChecklistsTab
              clubId={clubId}
              {...checklists}
              onViewEvaluation={handleViewEvaluation}
            />
          </TabsContent>

          {/* Shifts Tab */}
          <TabsContent value="shifts">
            <ShiftsTab clubId={clubId} {...shifts} />
          </TabsContent>

          {/* Handovers Tab */}
          <TabsContent value="handovers">
            <HandoversTab clubId={clubId} {...handovers} />
          </TabsContent>
        </Tabs>

        {/* Image viewer for equipment task photos */}
        <ImageViewer
          isOpen={equipment.viewerOpen}
          onClose={() => equipment.setViewerOpen(false)}
          src={equipment.viewerImage}
          images={equipment.currentTaskPhotos}
          onNext={equipment.handleNextImage}
          onPrev={equipment.handlePrevImage}
        />
      </div>
    </PageShell>
  );
}

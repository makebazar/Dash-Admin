"use client"

import { useState, useTransition } from "react"
import { Plus, Pencil, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { createCategory, updateCategory, deleteCategory } from "../actions"
import type { Category } from "../types"
import { useParams } from "next/navigation"
import { useUiDialogs } from "./useUiDialogs"

interface CategoriesTabProps {
    categories: Category[]
    currentUserId: string
}

export function CategoriesTab({ categories, currentUserId }: CategoriesTabProps) {
    const params = useParams()
    const clubId = params.clubId as string
    
    const [isDialogOpen, setIsDialogOpen] = useState(false)
    const [editingCategory, setEditingCategory] = useState<Partial<Category> | null>(null)
    const [isPending, startTransition] = useTransition()
    const { confirmAction, showMessage, Dialogs } = useUiDialogs()

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!editingCategory?.name) return

        startTransition(async () => {
            try {
                if (editingCategory.id) {
                    await updateCategory(editingCategory.id, clubId, currentUserId, {
                        name: editingCategory.name!,
                        description: editingCategory.description,
                        parent_id: editingCategory.parent_id
                    })
                } else {
                    await createCategory(clubId, currentUserId, {
                        name: editingCategory.name!,
                        description: editingCategory.description,
                        parent_id: editingCategory.parent_id
                    })
                }
                setIsDialogOpen(false)
                setEditingCategory(null)
            } catch (err: any) {
                console.error(err)
                showMessage({ title: "Ошибка", description: err.message || "Ошибка при сохранении" })
            }
        })
    }

    const handleDelete = async (id: number) => {
        const confirmed = await confirmAction({
            title: "Удаление категории",
            description: "Вы уверены?",
            confirmText: "Удалить"
        })
        if (!confirmed) return
        startTransition(async () => {
            try {
                await deleteCategory(id, clubId, currentUserId)
            } catch (err: any) {
                showMessage({ title: "Ошибка", description: err.message || "Ошибка при удалении" })
            }
        })
    }

    const openCreate = () => {
        setEditingCategory({ name: '', description: '', parent_id: null })
        setIsDialogOpen(true)
    }

    const openEdit = (cat: Category) => {
        setEditingCategory(cat)
        setIsDialogOpen(true)
    }

    return (
        <div className="space-y-4">
            <div className="flex justify-between items-center bg-white p-4 rounded-2xl border border-slate-200">
                <h3 className="font-semibold text-slate-900 text-sm">
                    Категории товаров
                </h3>
                <Button onClick={openCreate}>
                    <Plus className="mr-2 h-4 w-4" />
                    Создать категорию
                </Button>
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Название</TableHead>
                            <TableHead>Описание</TableHead>
                            <TableHead>Родительская категория</TableHead>
                            <TableHead className="text-right">Товаров</TableHead>
                            <TableHead className="w-[100px]"></TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {categories.map(cat => (
                            <TableRow key={cat.id}>
                                <TableCell className="font-medium">{cat.name}</TableCell>
                                <TableCell className="text-muted-foreground text-sm max-w-xs truncate">
                                    {cat.description || "—"}
                                </TableCell>
                                <TableCell>
                                    {cat.parent_name ? (
                                        <span className="bg-accent px-2 py-1 rounded text-xs text-muted-foreground">
                                            {cat.parent_name}
                                        </span>
                                    ) : "—"}
                                </TableCell>
                                <TableCell className="text-right">{cat.products_count}</TableCell>
                                <TableCell>
                                    <div className="flex justify-end gap-2">
                                        <Button aria-label={`Редактировать категорию ${cat.name}`} variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(cat)}>
                                            <Pencil className="h-4 w-4" />
                                        </Button>
                                        <Button aria-label={`Удалить категорию ${cat.name}`} variant="ghost" size="icon" className="h-8 w-8 text-red-500" onClick={() => handleDelete(cat.id)}>
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </TableCell>
                            </TableRow>
                        ))}
                        {categories.length === 0 && (
                            <TableRow>
                                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                                    Категорий нет
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>

            {/* Mobile View */}
            <div className="md:hidden space-y-3">
                {categories.length === 0 ? (
                    <div className="py-12 text-center text-muted-foreground italic bg-card rounded-xl border border-dashed">Категорий нет</div>
                ) : categories.map(cat => (
                    <div key={cat.id} className="bg-white rounded-2xl border border-slate-200 p-4 relative">
                        <div className="flex justify-between items-start mb-2">
                            <div className="flex flex-col">
                                <h4 className="font-bold text-foreground text-base">{cat.name}</h4>
                                {cat.parent_name && (
                                    <p className="text-[10px] text-muted-foreground/70 font-bold uppercase tracking-wider">Родитель: {cat.parent_name}</p>
                                )}
                            </div>
                            <div className="flex items-center gap-1">
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground/70" onClick={() => openEdit(cat)}>
                                    <Pencil className="h-4 w-4" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-red-400" onClick={() => handleDelete(cat.id)}>
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </div>
                        </div>
                        {cat.description && (
                            <p className="text-sm text-muted-foreground line-clamp-2 mb-3 italic">"{cat.description}"</p>
                        )}
                        <div className="pt-3 border-t border-slate-50 flex justify-between items-center">
                            <span className="text-xs text-muted-foreground/70 font-medium">Товаров в категории</span>
                            <Badge variant="secondary" className="bg-blue-50 text-blue-600 border-none font-bold">
                                {cat.products_count} шт.
                            </Badge>
                        </div>
                    </div>
                ))}
            </div>

            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{editingCategory?.id ? 'Редактирование категории' : 'Новая категория'}</DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleSave} className="space-y-4">
                        <div className="space-y-2">
                            <Label>Название <span className="text-red-500">*</span></Label>
                            <Input 
                                value={editingCategory?.name || ''} 
                                onChange={e => setEditingCategory(prev => ({ ...prev!, name: e.target.value }))}
                                required
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>Родительская категория</Label>
                            <Select 
                                value={editingCategory?.parent_id?.toString() || "none"} 
                                onValueChange={v => setEditingCategory(prev => ({ ...prev!, parent_id: v === "none" ? null : Number(v) }))}
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder="Без родителя" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">Корень (Без родителя)</SelectItem>
                                    {categories
                                        .filter(c => c.id !== editingCategory?.id) // Prevent self-parenting in UI
                                        .map(c => (
                                            <SelectItem key={c.id} value={c.id.toString()}>{c.name}</SelectItem>
                                        ))
                                    }
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label>Описание</Label>
                            <Textarea 
                                value={editingCategory?.description || ''} 
                                onChange={e => setEditingCategory(prev => ({ ...prev!, description: e.target.value }))}
                            />
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>Отмена</Button>
                            <Button type="submit" disabled={isPending}>Сохранить</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
            {Dialogs}
        </div>
    )
}

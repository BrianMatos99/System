import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Printer,
  ArrowLeft,
  ArrowRight,
  ShoppingBag,
  X,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useToast } from '../lib/toast';
import { BRAND_LOGO_URL } from '../App';
import { IdealBrandMark } from './IdealBrandMark';
import { NewOrderWorkbench } from './NewOrderWorkbench';
import {
  AssemblyType,
  Customer,
  OS_STATUS_LABELS,
  OS_STATUS_ORDER,
  Prescription,
  Product,
  ServiceOrder,
  ServiceOrderStatus,
  Shop,
  StaffMember,
  StoreUnit,
  addDaysISO,
  formatBRL,
  formatDateBR,
  todayISO,
} from '../types/optical';

interface Props {
  uid: string;
  shop: Shop;
  stores: StoreUnit[];
  staff: StaffMember[];
  customers: Customer[];
  prescriptions: Prescription[];
  products: Product[];
  orders: ServiceOrder[];
  activeStoreId: string;
  initialViewMode?: 'pipeline' | 'table';
  prefillOrder?: { customer: Customer; prescription?: Prescription } | null;
  openNewWorkbenchSignal?: number;
  onClearPrefill: () => void;
  onSendOrderToPOS: (order: ServiceOrder) => void;
}

export const ServiceOrdersView: React.FC<Props> = ({
  uid,
  shop,
  stores,
  staff,
  customers,
  prescriptions,
  products,
  orders,
  activeStoreId,
  initialViewMode = 'pipeline',
  prefillOrder,
  openNewWorkbenchSignal,
  onClearPrefill,
  onSendOrderToPOS,
}) => {
  const { notify } = useToast();
  const [creatingNew, setCreatingNew] = useState(false);
  const [initialCustomer, setInitialCustomer] = useState<Customer | null>(null);
  const [initialRx, setInitialRx] = useState<Prescription | null>(null);

  const [viewMode, setViewMode] = useState<'pipeline' | 'table'>(initialViewMode);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [editingOrder, setEditingOrder] = useState<ServiceOrder | null>(null);
  const [printOrder, setPrintOrder] = useState<ServiceOrder | null>(null);
  const [logoError, setLogoError] = useState(false);
  const [saving, setSaving] = useState(false);

  const sellers = staff.filter((s) => s.active && (s.role === 'vendedor' || s.role === 'gerente'));
  const assemblers = staff.filter((s) => s.active && s.role === 'montador');

  const [oStoreId, setOStoreId] = useState(stores[0]?.id || 'store_matriz');
  const [oRxId, setORxId] = useState('');
  const [oSellerId, setOSellerId] = useState('');
  const [oAssemblerName, setOAssemblerName] = useState('');
  const [oFrameDesc, setOFrameDesc] = useState('');
  const [oLensDesc, setOLensDesc] = useState('');
  const [oTreatments, setOTreatments] = useState('');
  const [oAssemblyType, setOAssemblyType] = useState<AssemblyType>('montagem_propria');
  const [oLabName, setOLabName] = useState('Oficina Própria');
  const [oLabCode, setOLabCode] = useState('');
  const [oDueDate, setODueDate] = useState(addDaysISO(5));
  const [oStatus, setOStatus] = useState<ServiceOrderStatus>('aprovado');
  const [oTotal, setOTotal] = useState('0');
  const [oDeposit, setODeposit] = useState('0');
  const [oNotes, setONotes] = useState('');

  useEffect(() => {
    if (prefillOrder) {
      setInitialCustomer(prefillOrder.customer);
      setInitialRx(prefillOrder.prescription || null);
      setCreatingNew(true);
      onClearPrefill();
    }
  }, [prefillOrder, onClearPrefill]);

  useEffect(() => {
    setViewMode(initialViewMode);
  }, [initialViewMode]);

  useEffect(() => {
    if (openNewWorkbenchSignal && openNewWorkbenchSignal > 0) {
      setInitialCustomer(null);
      setInitialRx(null);
      setCreatingNew(true);
    }
  }, [openNewWorkbenchSignal]);

  const filteredOrders = useMemo(() => {
    return orders
      .filter((o) => activeStoreId === 'all' || o.storeId === activeStoreId)
      .filter((o) => statusFilter === 'all' || o.status === statusFilter)
      .filter((o) => {
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          (o.labOrderCode || '').toLowerCase().includes(q) ||
          o.frameDescription.toLowerCase().includes(q)
        );
      });
  }, [orders, activeStoreId, statusFilter, search]);

  const openEditModal = (o: ServiceOrder) => {
    setEditingOrder(o);
    setOStoreId(o.storeId);
    setORxId(o.prescriptionId || '');
    setOSellerId(o.sellerId || '');
    setOAssemblerName(o.assemblerName || assemblers[0]?.name || '');
    setOFrameDesc(o.frameDescription);
    setOLensDesc(o.lensDescription);
    setOTreatments(o.treatments || '');
    setOAssemblyType(o.assemblyType);
    setOLabName(o.labName || 'Oficina Própria');
    setOLabCode(o.labOrderCode || '');
    setODueDate(o.dueDate || addDaysISO(5));
    setOStatus(o.status);
    setOTotal(String(o.totalAmount));
    setODeposit(String(o.depositAmount));
    setONotes(o.notes || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder) return;
    const seller = staff.find((s) => s.id === oSellerId);
    setSaving(true);
    try {
      await updateDoc(doc(db, 'shops', shop.id, 'serviceOrders', editingOrder.id), {
        storeId: oStoreId,
        prescriptionId: oRxId,
        prescriptionSummary: editingOrder.prescriptionSummary || '',
        sellerId: seller?.id || '',
        sellerName: (seller?.name || '').slice(0, 80),
        assemblerName: oAssemblerName.trim().slice(0, 80),
        frameDescription: (oFrameDesc || 'Armação própria').slice(0, 120),
        frameProductId: editingOrder.frameProductId || '',
        lensDescription: (oLensDesc || 'Lente oftálmica').slice(0, 160),
        treatments: oTreatments.trim().slice(0, 120),
        assemblyType: oAssemblyType,
        labName: oLabName.trim().slice(0, 80),
        labOrderCode: oLabCode.trim().slice(0, 40),
        dueDate: oDueDate.slice(0, 12),
        status: oStatus,
        totalAmount: Math.max(0, Number(oTotal) || 0),
        depositAmount: Math.max(0, Number(oDeposit) || 0),
        whatsappNotified: editingOrder.whatsappNotified,
        notes: oNotes.trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      });
      notify(`${editingOrder.orderNumber} atualizada!`);
      setEditingOrder(null);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `shops/${shop.id}/serviceOrders/${editingOrder.id}`
      );
    } finally {
      setSaving(false);
    }
  };

  const advanceStatus = async (order: ServiceOrder) => {
    const idx = OS_STATUS_ORDER.indexOf(order.status);
    if (idx === -1 || idx >= OS_STATUS_ORDER.length - 1) return;
    const nextStatus = OS_STATUS_ORDER[idx + 1];
    try {
      await updateDoc(doc(db, 'shops', shop.id, 'serviceOrders', order.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      notify(`${order.orderNumber} movida para "${OS_STATUS_LABELS[nextStatus]}".`);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `shops/${shop.id}/serviceOrders/${order.id}`
      );
    }
  };

  const revertStatus = async (order: ServiceOrder) => {
    const idx = OS_STATUS_ORDER.indexOf(order.status);
    if (idx <= 0) return;
    const prevStatus = OS_STATUS_ORDER[idx - 1];
    try {
      await updateDoc(doc(db, 'shops', shop.id, 'serviceOrders', order.id), {
        status: prevStatus,
        updatedAt: serverTimestamp(),
      });
      notify(`${order.orderNumber} retornada para "${OS_STATUS_LABELS[prevStatus]}".`, 'info');
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `shops/${shop.id}/serviceOrders/${order.id}`
      );
    }
  };

  const today = todayISO();

  if (creatingNew) {
    return (
      <NewOrderWorkbench
        uid={uid}
        shop={shop}
        stores={stores}
        staff={staff}
        customers={customers}
        prescriptions={prescriptions}
        products={products}
        ordersCount={orders.length}
        activeStoreId={activeStoreId}
        initialCustomer={initialCustomer}
        initialPrescription={initialRx}
        onCancel={() => setCreatingNew(false)}
        onCreated={() => setCreatingNew(false)}
      />
    );
  }

  return (
    <div className="space-y-6 ideal-pop">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            {viewMode === 'table'
              ? 'Pedidos e Ordens de Serviço'
              : 'Etapas O.S. e Bancada de Montagem'}
          </h1>
          <p className="text-sm text-slate-400">
            Controle completo do orçamento à montagem própria e entrega ao cliente.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setInitialCustomer(null);
            setInitialRx(null);
            setCreatingNew(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#090B0E] tech-btn-gold rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Nova OS + Receita</span>
        </button>
      </div>

      {/* Filtros e Modo de Visualização */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar OS, cliente, armação ou cód..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#0B0D11] text-white border border-white/15 placeholder:text-slate-500 rounded-lg focus:outline-none focus:border-[#FFD000]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-[#0B0D11] text-white border border-white/15 rounded-lg focus:outline-none focus:border-[#FFD000]"
          >
            <option value="all">Todas as etapas</option>
            {OS_STATUS_ORDER.map((st) => (
              <option key={st} value={st}>
                {OS_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 tech-surface border border-white/10 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setViewMode('pipeline')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer border ideal-pill-pop ${
              viewMode === 'pipeline'
                ? 'bg-[#FFD000]/15 text-[#FFD000] border-[#FFD000]/45 font-semibold'
                : 'text-slate-400 hover:text-white border-transparent'
            }`}
          >
            Quadro por Etapas
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer border ideal-pill-pop ${
              viewMode === 'table'
                ? 'bg-[#FFD000]/15 text-[#FFD000] border-[#FFD000]/45 font-semibold'
                : 'text-slate-400 hover:text-white border-transparent'
            }`}
          >
            Lista Detalhada
          </button>
        </div>
      </div>

      {/* Visualização Pipeline / Quadro */}
      {viewMode === 'pipeline' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {OS_STATUS_ORDER.map((stage) => {
            const stageOrders = filteredOrders.filter((o) => o.status === stage);
            const isTerminal = stage === 'entregue';
            return (
              <div
                key={stage}
                className="tech-surface tech-reticle border border-white/10 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <span className="font-display text-sm font-semibold text-white">
                    {OS_STATUS_LABELS[stage]}
                  </span>
                  <span className="font-mono text-xs font-bold text-[#FFD000] tabular-nums">
                    {stageOrders.length}
                  </span>
                </div>

                {stageOrders.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">Sem pedidos</p>
                ) : (
                  <div className="space-y-3">
                    {stageOrders.map((order) => {
                      const remaining = Math.max(0, order.totalAmount - order.depositAmount);
                      const stageIdx = OS_STATUS_ORDER.indexOf(order.status);
                      const isOverdue = !isTerminal && Boolean(order.dueDate) && order.dueDate! < today;
                      const isDueToday = !isTerminal && order.dueDate === today;
                      return (
                        <div
                          key={order.id}
                          className="tech-inset border border-white/10 rounded-lg p-3 space-y-2.5 hover:border-[#FFD000]/45 transition-colors ideal-card-pop"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono font-bold text-[#FFD000] tabular-nums">
                              {order.orderNumber}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                                isOverdue
                                  ? 'text-rose-400 font-semibold'
                                  : isDueToday
                                  ? 'text-amber-300 font-semibold'
                                  : 'text-slate-400'
                              }`}
                            >
                              {isOverdue ? (
                                <AlertTriangle className="w-3 h-3" />
                              ) : isDueToday ? (
                                <Clock className="w-3 h-3" />
                              ) : null}
                              {isOverdue
                                ? `Atrasada · ${formatDateBR(order.dueDate)}`
                                : isDueToday
                                ? 'Entrega hoje'
                                : formatDateBR(order.dueDate)}
                            </span>
                          </div>

                          <div>
                            <p className="text-sm font-semibold text-white truncate">
                              {order.customerName}
                            </p>
                            <p className="text-xs text-slate-300 truncate">
                              {order.frameDescription}
                            </p>
                            <p className="text-xs text-slate-400 truncate">
                              {order.lensDescription}
                            </p>
                            {order.prescriptionSummary && (
                              <p className="text-[11px] font-mono text-slate-400 truncate mt-1">
                                {order.prescriptionSummary}
                              </p>
                            )}
                          </div>

                          <div className="text-xs text-slate-400 flex items-center justify-between">
                            <span>
                              {order.assemblyType === 'montagem_propria'
                                ? 'Montagem própria'
                                : `Lab: ${order.labName || 'Externo'}`}
                            </span>
                            <span className="font-mono font-semibold text-white tabular-nums">
                              {formatBRL(order.totalAmount)}
                            </span>
                          </div>

                          {remaining > 0 && (
                            <p className="text-xs font-mono font-medium text-amber-300 tabular-nums">
                              Saldo: {formatBRL(remaining)}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/10">
                            {stageIdx > 0 && (
                              <button
                                type="button"
                                onClick={() => revertStatus(order)}
                                title="Recuar para etapa anterior"
                                aria-label={`Recuar etapa da ${order.orderNumber}`}
                                className="p-1.5 text-xs text-slate-300 hover:text-white bg-white/[0.05] border border-white/15 rounded hover:bg-white/[0.1] cursor-pointer ideal-pill-pop"
                              >
                                <ArrowLeft className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {!isTerminal && (
                              <button
                                type="button"
                                onClick={() => advanceStatus(order)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#090B0E] tech-btn-gold rounded cursor-pointer"
                              >
                                <span>Avançar</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditModal(order)}
                              className="px-2 py-1.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                            >
                              Detalhes
                            </button>
                            <button
                              type="button"
                              onClick={() => setPrintOrder(order)}
                              title="Imprimir OS"
                              aria-label={`Imprimir ${order.orderNumber}`}
                              className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {remaining > 0 && stage !== 'entregue' && (
                              <button
                                type="button"
                                onClick={() => onSendOrderToPOS(order)}
                                title="Cobrar no PDV"
                                aria-label={`Cobrar ${order.orderNumber} no PDV`}
                                className="p-1.5 text-[#FFD000] hover:text-[#FFE45E] cursor-pointer ml-auto"
                              >
                                <ShoppingBag className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Visualização Lista */
        <div className="tech-surface border border-white/10 rounded-xl overflow-hidden">
          {filteredOrders.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Nenhuma ordem de serviço encontrada.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="tech-thead border-b border-white/10 text-xs text-slate-400">
                  <tr>
                    <th className="text-left font-medium px-4 py-2.5">OS</th>
                    <th className="text-left font-medium px-4 py-2.5">Cliente</th>
                    <th className="text-left font-medium px-4 py-2.5">Armação / Lente</th>
                    <th className="text-left font-medium px-4 py-2.5">Montagem</th>
                    <th className="text-left font-medium px-4 py-2.5">Etapa</th>
                    <th className="text-right font-medium px-4 py-2.5">Total</th>
                    <th className="text-right font-medium px-4 py-2.5">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {filteredOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-white/[0.04]">
                      <td className="px-4 py-3 font-mono text-xs font-bold text-[#FFD000] tabular-nums">
                        {order.orderNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-white">{order.customerName}</p>
                        <p className="text-xs font-mono text-slate-400 tabular-nums">
                          Entrega {formatDateBR(order.dueDate)}
                        </p>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <p className="text-slate-200 truncate">{order.frameDescription}</p>
                        <p className="text-xs text-slate-400 truncate">{order.lensDescription}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-300">
                        <p>
                          {order.assemblyType === 'montagem_propria'
                            ? 'Montagem própria'
                            : 'Lab externo'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-200">
                        {OS_STATUS_LABELS[order.status]}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-white tabular-nums">
                        {formatBRL(order.totalAmount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(order)}
                            className="text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => onSendOrderToPOS(order)}
                            className="text-xs font-semibold text-[#FFD000] hover:text-[#FFE45E] cursor-pointer"
                          >
                            Caixa
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal Editar OS */}
      {editingOrder && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="tech-surface tech-reticle border border-white/15 rounded-xl max-w-xl w-full p-6 space-y-4 my-8 shadow-2xl ideal-pop">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">
                Editar {editingOrder.orderNumber} — {editingOrder.customerName}
              </h3>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Armação
                  </label>
                  <input
                    required
                    maxLength={120}
                    value={oFrameDesc}
                    onChange={(e) => setOFrameDesc(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#0B0D11] text-white border border-white/15 rounded-lg focus:outline-none focus:border-[#FFD000]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Lente oftálmica
                  </label>
                  <input
                    required
                    maxLength={160}
                    value={oLensDesc}
                    onChange={(e) => setOLensDesc(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#0B0D11] text-white border border-white/15 rounded-lg focus:outline-none focus:border-[#FFD000]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Tratamentos
                  </label>
                  <input
                    maxLength={120}
                    value={oTreatments}
                    onChange={(e) => setOTreatments(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#0B0D11] text-white border border-white/15 rounded-lg focus:outline-none focus:border-[#FFD000]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Etapa
                  </label>
                  <select
                    value={oStatus}
                    onChange={(e) => setOStatus(e.target.value as ServiceOrderStatus)}
                    className="w-full px-3 py-2 text-sm bg-[#0B0D11] text-white border border-white/15 rounded-lg focus:outline-none focus:border-[#FFD000]"
                  >
                    {OS_STATUS_ORDER.map((st) => (
                      <option key={st} value={st}>
                        {OS_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Vendedor
                  </label>
                  <select
                    value={oSellerId}
                    onChange={(e) => setOSellerId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#0B0D11] text-white border border-white/15 rounded-lg focus:outline-none focus:border-[#FFD000]"
                  >
                    <option value="">Balcão</option>
                    {sellers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Previsão entrega
                  </label>
                  <input
                    type="date"
                    value={oDueDate}
                    onChange={(e) => setODueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#0B0D11] text-white border border-white/15 rounded-lg focus:outline-none focus:border-[#FFD000]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Total (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={oTotal}
                    onChange={(e) => setOTotal(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0B0D11] text-white border border-white/15 rounded-lg focus:outline-none focus:border-[#FFD000]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Sinal (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={oDeposit}
                    onChange={(e) => setODeposit(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0B0D11] text-white border border-white/15 rounded-lg focus:outline-none focus:border-[#FFD000]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Observações
                  </label>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={oNotes}
                    onChange={(e) => setONotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#0B0D11] text-white border border-white/15 rounded-lg focus:outline-none focus:border-[#FFD000]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingOrder(null)}
                  className="px-4 py-2 text-sm text-slate-200 bg-white/[0.05] border border-white/15 rounded-lg hover:bg-white/[0.1] cursor-pointer ideal-pill-pop"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold text-[#090B0E] tech-btn-gold rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Espelho / Impressão de OS */}
      {printOrder && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="tech-surface tech-reticle border border-white/15 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-2xl ideal-pop">
            <div className="flex items-center justify-between no-print">
              <h3 className="font-display text-lg font-bold text-white">
                Ficha da Ordem de Serviço
              </h3>
              <button
                type="button"
                onClick={() => setPrintOrder(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-white text-slate-900 border border-slate-300 rounded-lg p-5 space-y-3 text-sm">
              <div className="flex justify-between items-center gap-3 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-3">
                  {!logoError ? (
                    <div className="h-9 w-28 rounded bg-[#FFD000] px-1.5 py-0.5 border border-amber-500/40 shrink-0 flex items-center justify-center overflow-hidden">
                      <img
                        src={BRAND_LOGO_URL}
                        alt={shop.name}
                        referrerPolicy="no-referrer"
                        onError={() => setLogoError(true)}
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : (
                    <IdealBrandMark shopName={shop.name} compact className="w-28 shrink-0" />
                  )}
                  <div>
                    <p className="font-display font-bold text-base text-slate-900">{shop.name}</p>
                    <p className="text-xs text-slate-500">
                      {stores.find((s) => s.id === printOrder.storeId)?.name}
                    </p>
                  </div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <p className="font-bold text-slate-900">{printOrder.orderNumber}</p>
                  <p className="text-xs text-slate-500">
                    Entrega: {formatDateBR(printOrder.dueDate)}
                  </p>
                </div>
              </div>

              <div className="space-y-1 text-xs">
                <p>
                  <span className="font-semibold text-slate-700">Cliente:</span>{' '}
                  {printOrder.customerName} ({printOrder.customerPhone})
                </p>
                {printOrder.prescriptionSummary && (
                  <p className="font-mono text-slate-700">
                    Receita: {printOrder.prescriptionSummary}
                  </p>
                )}
                <p>
                  <span className="font-semibold text-slate-700">Armação:</span>{' '}
                  {printOrder.frameDescription}
                </p>
                <p>
                  <span className="font-semibold text-slate-700">Lentes:</span>{' '}
                  {printOrder.lensDescription}
                  {printOrder.treatments ? ` (${printOrder.treatments})` : ''}
                </p>
              </div>

              <div className="border-t border-slate-200 pt-3 flex justify-between font-mono text-xs tabular-nums">
                <span>Total: {formatBRL(printOrder.totalAmount)}</span>
                <span>Sinal: {formatBRL(printOrder.depositAmount)}</span>
                <span className="font-bold">
                  Saldo: {formatBRL(Math.max(0, printOrder.totalAmount - printOrder.depositAmount))}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#090B0E] tech-btn-gold rounded-lg cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir Ficha</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

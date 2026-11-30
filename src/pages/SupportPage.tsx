import { CircleAlert, CircleCheck, ClipboardPlus, CloudOff, History, RefreshCw, Send } from 'lucide-react';
import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { apiClient } from '../services/apiClient';

interface ServiceTicket {
  ticketId: string;
  customerName: string;
  consumerNumber: string;
  propertyAddress: string;
  category: 'panel_cleaning' | 'inverter_inspection' | 'meter_billing' | 'structural_check' | 'general_support';
  description: string;
  urgency: 'routine' | 'medium' | 'urgent';
  preferredDate?: string;
  status: 'submitted' | 'open' | 'under_review' | 'technician_assigned' | 'in_progress' | 'resolved' | 'closed';
  assignedEngineer?: string;
  resolutionNotes?: string;
  createdAt: string;
}

export const SupportPage: React.FC = () => {
  const { currentUser, workspaceMode } = useApp();

  const [tickets, setTickets] = useState<ServiceTicket[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Form State
  const [category, setCategory] = useState<ServiceTicket['category']>('panel_cleaning');
  const [urgency, setUrgency] = useState<ServiceTicket['urgency']>('routine');
  const [preferredDate, setPreferredDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().split('T')[0];
  });
  const [description, setDescription] = useState('');
  const [consumerNumber, setConsumerNumber] = useState(currentUser.consumerNumber);
  const [propertyAddress, setPropertyAddress] = useState('');

  // Staff action state
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [newStatus, setNewStatus] = useState<ServiceTicket['status']>('in_progress');
  const [assignedEngineer, setAssignedEngineer] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchTickets = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiClient.getServiceRequests();
      if (res.success && Array.isArray(res.data)) {
        setTickets(res.data);
      } else {
        setTickets([]);
        setLoadError(res.error || 'Failed to load tickets from server');
      }
    } catch (err: any) {
      console.error('Failed to load service tickets', err);
      setLoadError(err.message || 'Service request endpoint unreachable');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      setErrorMessage('Please provide a brief description of the service required.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiClient.createServiceRequest({
        consumerNumber: consumerNumber.trim(),
        propertyAddress: propertyAddress.trim(),
        category,
        description: description.trim(),
        urgency,
        preferredDate: preferredDate || undefined
      });

      if (res.success && res.data) {
        setSuccessMessage(`Service request ${res.data.ticketId} saved.`);
        setDescription('');
        fetchTickets();
      } else {
        setErrorMessage(res.error || 'Failed to submit service request. Please try again.');
      }
    } catch (err: any) {
      setErrorMessage(`Error submitting request: ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateTicket = async (ticketId: string) => {
    try {
      const res = await apiClient.updateServiceRequestStatus(ticketId, {
        status: newStatus,
        assignedEngineer,
        resolutionNotes
      });
      if (res.success) {
        setSelectedTicketId(null);
        setResolutionNotes('');
        fetchTickets();
      } else {
        alert(`Update failed: ${res.error}`);
      }
    } catch (err: any) {
      alert(`Error updating ticket: ${err.message}`);
    }
  };

  const getCategoryLabel = (cat: ServiceTicket['category']) => {
    switch (cat) {
      case 'panel_cleaning':
        return 'Panel Cleaning & Wash';
      case 'inverter_inspection':
        return 'Inverter Inspection & Health';
      case 'meter_billing':
        return 'Net-Metering & Billing';
      case 'structural_check':
        return 'Structural & Civil Audit';
      default:
        return 'General Technical Support';
    }
  };



  return (
    <div className="flex flex-col w-full px-4 pb-16 space-y-6 max-w-5xl mx-auto animate-in fade-in">
      
      <header className="sol-assessment-heading">
        <p className="sol-kicker"><span /> Service workspace</p>
        <h1>{workspaceMode === 'customer' ? 'Maintenance and support' : 'General service queue'}</h1>
        <p>Use this screen for general service requests. Installation-linked maintenance is available in your solar workspace.</p>
      </header>

      {/* Form & List Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Customer Ticket Submission Form */}
        {workspaceMode === 'customer' && (
          <div className="lg:col-span-5 sol-panel space-y-4">
            <h2 className="font-headline text-base font-bold text-[#002620] flex items-center gap-2">
              <span className="text-[#006b57]"><ClipboardPlus size={17} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
              <span>Submit a Service Request</span>
            </h2>

            {successMessage && (
              <div role="status" className="p-3 bg-[#ecfdf5] border border-[#a7f3d0] rounded-xl text-xs text-[#065f46] flex items-start gap-2">
                <span className="text-[18px] shrink-0 text-[#059669]"><CircleCheck size={18} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
                <span>{successMessage}</span>
              </div>
            )}

            {errorMessage && (
              <div role="alert" className="p-3 bg-[#fef2f2] border border-[#fecaca] rounded-xl text-xs text-[#991b1b] flex items-start gap-2">
                <span className="text-[18px] shrink-0 text-[#dc2626]"><CircleAlert size={18} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              <div>
                <label htmlFor="service-category" className="sol-field-label">Service Category</label>
                <select
                  id="service-category" value={category}
                  onChange={(e) => setCategory(e.target.value as ServiceTicket['category'])}
                  className="sol-field"
                >
                  <option value="panel_cleaning">Scheduled Panel Cleaning &amp; Soiling Wash</option>
                  <option value="inverter_inspection">Inverter Fault or Generation Anomaly</option>
                  <option value="meter_billing">Net-Metering / DISCOM Export Discrepancy</option>
                  <option value="structural_check">Mounting Structure &amp; Waterproofing Inspection</option>
                  <option value="general_support">General System Query / Annual Health Check</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="service-urgency" className="sol-field-label">Urgency</label>
                  <select
                    id="service-urgency" value={urgency}
                    onChange={(e) => setUrgency(e.target.value as ServiceTicket['urgency'])}
                    className="sol-field"
                  >
                    <option value="routine">Routine</option>
                    <option value="medium">Medium</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="service-preferredDate" className="sol-field-label">Preferred Date</label>
                  <input
                    type="date"
                    id="service-preferredDate" value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    className="sol-field"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="service-description" className="sol-field-label">Description &amp; Observed Symptoms</label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  id="service-description" value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Inverter LED blinking yellow, or request seasonal panel cleaning after dust storm..."
                  className="sol-field"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="block font-semibold mb-1">Consumer account</span>
                  <input required inputMode="numeric" pattern="[0-9]{5,16}" value={consumerNumber}
                    onChange={event => setConsumerNumber(event.target.value)}
                    className="w-full rounded-lg border border-[#cbd2ca] bg-white px-3 py-2" />
                </label>
                <label className="block">
                  <span className="block font-semibold mb-1">Property address</span>
                  <input required maxLength={250} value={propertyAddress}
                    onChange={event => setPropertyAddress(event.target.value)}
                    className="w-full rounded-lg border border-[#cbd2ca] bg-white px-3 py-2" />
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-[#002620] hover:bg-[#003d34] disabled:opacity-50 text-white font-semibold text-xs transition-colors shadow-sm flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <span className="w-2 h-2 rounded-full bg-white animate-ping"></span>
                    <span>Submitting Request...</span>
                  </>
                ) : (
                  <>
                    <span className="text-[16px]"><Send size={16} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
                    <span>Dispatch Service Ticket</span>
                  </>
                )}
              </button>
            </form>
          </div>
        )}

        {/* Tickets History / Staff Dispatch Board */}
        <div className={`${workspaceMode === 'customer' ? 'lg:col-span-7' : 'lg:col-span-12'} sol-panel space-y-4`}>
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-base font-bold text-[#002620] flex items-center gap-2">
              <span className="text-[#006b57]"><History size={17} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
              <span>{workspaceMode === 'customer' ? 'Your Service Ticket History' : 'All Customer Service Tickets (Persisted)'}</span>
            </h2>
            <button
              onClick={fetchTickets}
              disabled={loading}
              className="p-1.5 rounded-lg text-[#717976] hover:bg-[#f4faff] hover:text-[#002620] transition-colors"
              title="Refresh tickets" aria-label="Refresh tickets"
            >
              <span className={`text-[18px] ${loading ? 'animate-spin' : ''}`}><RefreshCw size={18} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
            </button>
          </div>

          {loading ? (
            <div role="status" className="p-8 text-center text-xs text-[#717976] bg-[#fbfbf9] rounded-xl border border-[#cbd2ca] flex items-center justify-center gap-2">
              <span className="text-[20px] animate-spin text-[#006b57]"><RefreshCw size={20} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
              <span>Loading service requests from database...</span>
            </div>
          ) : loadError ? (
            <div role="alert" className="p-4 bg-[#fef2f2] border border-[#fecaca] rounded-xl text-xs text-[#991b1b] flex items-start gap-2.5">
              <span className="text-[20px] shrink-0 text-[#dc2626]"><CloudOff size={20} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
              <div>
                <strong className="block font-semibold">Service Database Offline</strong>
                <p className="mt-0.5 text-[11px] leading-relaxed">{loadError}</p>
                <p className="mt-1 text-[10px] text-[#7f1d1d]">
                  Use Refresh tickets to try again.
                </p>
              </div>
            </div>
          ) : tickets.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#717976] bg-[#fbfbf9] rounded-xl border border-dashed border-[#cbd2ca]">
              <span className="text-[32px] text-[#006b57] mb-2 block"><CircleCheck size={32} className="inline-block shrink-0 align-text-bottom" aria-hidden="true" /></span>
              <strong>No open service requests found.</strong>
              <p className="mt-1">General service requests will appear here after submission.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => (
                <div
                  key={t.ticketId}
                  className="p-4 rounded-xl border border-[#e2f0f9] bg-[#fbfbf9] hover:bg-white transition-colors space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[#002620] break-all">{t.ticketId}</span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          ['resolved', 'closed'].includes(t.status)
                            ? 'bg-[#d1fae5] text-[#065f46]'
                            : 'bg-[#fef3c7] text-[#92400e]'
                        }`}>
                          {t.status.replace('_', ' ')}
                        </span>
                        <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${
                          t.urgency === 'urgent' ? 'bg-[#fee2e2] text-[#991b1b] font-bold' : 'bg-[#e2f0f9] text-[#404846]'
                        }`}>
                          {t.urgency}
                        </span>
                      </div>
                      <h4 className="font-bold text-[#002620] mt-1">{getCategoryLabel(t.category)}</h4>
                    </div>
                    <span className="text-[11px] text-[#717976] font-mono">
                      {new Date(t.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </div>

                  <p className="text-[#404846] leading-relaxed">{t.description}</p>

                  <div className="pt-2 border-t border-[#e2f0f9] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#717976]">
                    <div>
                      Customer: <strong className="text-[#002620]">{t.customerName}</strong> (CA #{t.consumerNumber})
                    </div>
                    <div>
                      Assigned Lead: <strong className="text-[#006b57]">{t.assignedEngineer || 'Unassigned'}</strong>
                    </div>
                  </div>

                  {t.resolutionNotes && (
                    <div className="p-2.5 bg-[#ecfdf5] border border-[#a7f3d0] rounded-lg text-[11px] text-[#065f46]">
                      <strong>Engineer Notes:</strong> {t.resolutionNotes}
                    </div>
                  )}

                  {/* Employee status update actions */}
                  {workspaceMode === 'employee' && (
                    <div className="pt-2 border-t border-[#e2f0f9] flex items-center justify-between">
                      {selectedTicketId === t.ticketId ? (
                        <div className="w-full space-y-2 pt-1">
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              aria-label="Ticket status" value={newStatus}
                              onChange={(e) => setNewStatus(e.target.value as ServiceTicket['status'])}
                              className="sol-field"
                            >
                              <option value="open">Open</option>
                              <option value="in_progress">In Progress</option>
                              <option value="resolved">Resolved</option>
                              <option value="closed">Closed</option>
                            </select>
                            <input
                              type="text"
                              aria-label="Assigned engineer" value={assignedEngineer}
                              onChange={(e) => setAssignedEngineer(e.target.value)}
                              placeholder="Assigned Engineer"
                              className="sol-field"
                            />
                          </div>
                          <input
                            type="text"
                            aria-label="Resolution notes" value={resolutionNotes}
                            onChange={(e) => setResolutionNotes(e.target.value)}
                            placeholder="Resolution notes or dispatch ETA..."
                            className="sol-field"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              onClick={() => setSelectedTicketId(null)}
                              className="px-2.5 py-1 text-xs text-[#717976] hover:underline"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={() => handleUpdateTicket(t.ticketId)}
                              className="px-3 py-1 bg-[#002620] text-white text-xs font-semibold rounded"
                            >
                              Save Status
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={() => {
                            setSelectedTicketId(t.ticketId);
                            setNewStatus(t.status);
                            setAssignedEngineer(t.assignedEngineer || '');
                            setResolutionNotes(t.resolutionNotes || '');
                          }}
                          className="px-2.5 py-1 rounded bg-[#e2f0f9] hover:bg-[#c0c8c5]/40 text-[#002620] font-semibold text-[11px] transition-colors"
                        >
                          Manage Ticket
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

    </div>
  );
};

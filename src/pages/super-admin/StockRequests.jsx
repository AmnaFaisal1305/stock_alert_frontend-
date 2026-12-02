import { useMemo } from 'react'
import { useQuery, useInfiniteQuery } from '@tanstack/react-query'
import { getStockRequests, getDistricts, getFacilities } from '../../lib/api'
import { useAuth } from '../../context/AuthContext'
import { ROLE_LABELS } from '../../lib/navigation'
import { useUrlFilters } from '../../hooks/useUrlState'
import { isOpenRequest } from '../../lib/stockRequests'
import { plural } from '../../lib/format'
import Select from '../../components/ui/Select'
import Button from '../../components/ui/Button'
import PageHeader from '../../components/shared/PageHeader'
import RequestList from '../../components/stock-requests/RequestList'

// Read-only, network-wide list for the Super Admin and the Observer (no renderActions).
export default function AdminStockRequests() {
  const { user } = useAuth()
  const [url, setUrl] = useUrlFilters({ district: '', uc: '', facility: '' })

  // Round 50: the most specific location goes to the API; pages of 200 follow nextCursor (opaque) as `before`.
  const where = url.facility ? { facilityId: url.facility } : url.uc ? { ucId: url.uc } : url.district ? { districtId: url.district } : {}
  const { data, isLoading, isError, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['stock-requests', 'admin', where],
    queryFn:  ({ pageParam }) => getStockRequests(undefined, { ...where, before: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  })
  const { data: districtData } = useQuery({ queryKey: ['districts'], queryFn: getDistricts })
  const { data: facilityData } = useQuery({ queryKey: ['facilities'], queryFn: () => getFacilities() })

  const facilities = useMemo(() => [...(facilityData?.facilities ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [facilityData])
  const requests = useMemo(() => (data?.pages ?? []).flatMap((p) => p.stockRequests ?? []), [data])
  const total = data?.pages?.[0]?.total ?? requests.length

  const districtOptions = [
    { value: '', label: 'All districts' },
    ...(districtData?.districts ?? []).map((d) => ({ value: d.id, label: d.name })),
  ]
  const ucOptions = useMemo(() => {
    const ucs = new Map()
    for (const f of facilities) if (f.ucId && f.districtId === url.district) ucs.set(f.ucId, f.ucName ?? '—')
    return [{ value: '', label: 'All UCs' }, ...[...ucs].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))]
  }, [facilities, url.district])
  const facilityOptions = [
    { value: '', label: 'All facilities' },
    ...facilities.filter((f) => f.ucId === url.uc).map((f) => ({ value: f.id, label: f.isActive === false ? `${f.name} (inactive)` : f.name })),
  ]

  const open = requests.filter(isOpenRequest)
  const blocked = open.filter((r) => r.blockedBy).length
  const filtered = !!(url.district || url.uc || url.facility)

  return (
    <div>
      <PageHeader
        breadcrumb={`${ROLE_LABELS[user?.role] ?? 'Super Admin'} › Records`}
        title="Stock Requests"
        subtitle={isLoading ? 'Requests from every facility' : `${plural(open.length, 'open request')}${blocked ? ` · ${blocked} waiting on a missing Head or UC Supervisor` : ''}`}
      />

      <div className="grid gap-3 grid-cols-1 sm:grid-cols-3 lg:grid-cols-[repeat(3,minmax(0,16rem))_auto] items-end mb-4">
        <Select
          id="sr-district"
          label="District"
          value={url.district}
          placeholder="All districts"
          options={districtOptions}
          onChange={(e) => setUrl({ district: e.target.value, uc: '', facility: '' })}
        />
        <Select
          id="sr-uc"
          label="UC"
          value={url.uc}
          placeholder={url.district ? 'All UCs' : 'Pick a district first'}
          options={ucOptions}
          disabled={!url.district}
          onChange={(e) => setUrl({ uc: e.target.value, facility: '' })}
        />
        <Select
          id="sr-facility"
          label="Facility"
          value={url.facility}
          placeholder={url.uc ? 'All facilities' : 'Pick a UC first'}
          options={facilityOptions}
          disabled={!url.uc}
          onChange={(e) => setUrl({ facility: e.target.value })}
        />
        {filtered && (
          <div><Button variant="ghost" onClick={() => setUrl({ district: '', uc: '', facility: '' })}>Clear</Button></div>
        )}
      </div>

      <RequestList
        requests={requests}
        isLoading={isLoading}
        isError={isError}
        error={error}
        onRetry={refetch}
        showFacility
        emptyHint={filtered ? 'No stock requests for this selection.' : 'Requests from every facility appear here.'}
      />

      {hasNextPage && (
        <div className="flex flex-wrap items-center justify-center gap-3 mt-4">
          <p className="text-sm text-text-muted tabular-nums">Showing {requests.length} of {plural(total, 'request')}</p>
          <Button variant="secondary" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
            {isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </div>
      )}
    </div>
  )
}

import { useForm } from '@inertiajs/react'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import SearchableSelect from '@/components/ui/SearchableSelect'
import { useEffect, useState } from 'react'
import axios from 'axios'

export default function UserForm({ user = null, onSubmit }) {
    const isEdit = Boolean(user)
    const { data, setData, processing } = useForm({
        name: user?.name ?? '',
        email: user?.email ?? '',
        code: user?.code ?? '',
        password: '',
        company_id: user?.companies?.[0]?.codmov ? String(user.companies[0].codmov) : '',
        role_id: user?.companies?.[0]?.pivot?.role_id ? String(user.companies[0].pivot.role_id) : '',
        profile_id: user?.companies?.[0]?.pivot?.profile_id ? String(user.companies[0].pivot.profile_id) : '',
        branch_id: user?.companies?.[0]?.pivot?.branch_id ? String(user.companies[0].pivot.branch_id) : '',
        coscen_id: user?.companies?.[0]?.pivot?.coscen_id ? String(user.companies[0].pivot.coscen_id) : '',
        prepos_id: user?.companies?.[0]?.pivot?.prepos_id ? String(user.companies[0].pivot.prepos_id) : '',
        prefac_id: user?.companies?.[0]?.pivot?.prefac_id ? String(user.companies[0].pivot.prefac_id) : '',
    })
    const [companies, setCompanies] = useState([])
    const [roles, setRoles] = useState([])
    const [profiles, setProfiles] = useState([])
    const [branches, setBranches] = useState([])
    const [coscens, setCoscens] = useState([])
    const [preposes, setPreposes] = useState([])
    const [prefacs, setPrefacs] = useState([])

    const loadCompanies = async (search = '') => {
        const res = await axios.get(route('soporte.empresas.index'), {
            params: { search },
        })
        setCompanies(res.data)
    }

    const loadRoles = async (search = '') => {
        const res = await axios.get(route('soporte.roles.index'), {
            params: { search },
        })
        setRoles(res.data)
    }

    const loadProfiles = async (search = '') => {
        const res = await axios.get(route('admin.perfiles.index'), {
            params: { search },
        })
        setProfiles(res.data)
    }

    const loadBranches = async (search = '') => {
        const res = await axios.get(route('admin.sedes.index'), {
            params: { search },
        })
        setBranches(res.data)
    }

    const loadCoscens = async (search = '') => {
        const res = await axios.get(route('admin.centro_costos.index'), {
            params: { search },
        })
        setCoscens(res.data)
    }

    const loadPreposes = async (search = '') => {
        const res = await axios.get(route('admin.prefijos.index'), {
            params: { search },
        })
        setPreposes(res.data)
    }

    const loadPrefacs = async (search = '') => {
        const res = await axios.get(route('admin.prefijos.index'), {
            params: { search },
        })
        setPrefacs(res.data)
    }

    useEffect(() => {
        loadCompanies()
        loadRoles()
        loadProfiles()
        loadBranches()
        loadCoscens()
        loadPreposes()
        loadPrefacs()
    }, [])


    useEffect(() => {
        if (!user) return

        setData(prev => ({
        ...prev,
        company_id: user.companies?.[0]?.codmov
            ? String(user.companies[0].codmov)
            : '',
        role_id: user.companies?.[0]?.pivot?.role_id
            ? String(user.companies[0].pivot.role_id)
            : '',
        profile_id: user.companies?.[0]?.pivot?.profile_id
            ? String(user.companies[0].pivot.profile_id)
            : '',
        branch_id: user.companies?.[0]?.pivot?.branch_id
            ? String(user.companies[0].pivot.branch_id)
            : '',
        coscen_id: user.companies?.[0]?.pivot?.coscen_id
            ? String(user.companies[0].pivot.coscen_id)
            : '',
        prepos_id: user.companies?.[0]?.pivot?.prepos_id
            ? String(user.companies[0].pivot.prepos_id)
            : '',
        prefac_id: user.companies?.[0]?.pivot?.prefac_id
            ? String(user.companies[0].pivot.prefac_id)
            : '',
        }))
    }, [user])

    const submit = e => {
        e.preventDefault()
        onSubmit(data)
    }

    return (
        <form onSubmit={submit} className="space-y-2">
            <div className="grid md:grid-cols-2 gap-3">
                <InputGroup>
                    <InputGroupAddon className="text-muted-foreground">
                        Código
                    </InputGroupAddon>
                    <InputGroupInput
                        value={data.code}
                        onChange={e => setData('code', e.target.value)}
                        disabled={isEdit}
                    />
                </InputGroup>
                <InputGroup>
                    <InputGroupAddon className="text-muted-foreground">
                        Nombre
                    </InputGroupAddon>
                    <InputGroupInput
                        value={data.name}
                        onChange={e => setData('name', e.target.value)}
                        disabled={isEdit}
                    />
                </InputGroup>
                <InputGroup>
                    <InputGroupAddon className="text-muted-foreground">
                        Correo
                    </InputGroupAddon>
                    <InputGroupInput
                        value={data.email}
                        onChange={e => setData('email', e.target.value)}
                        disabled={isEdit}
                    />
                </InputGroup>
                <InputGroup>
                    <InputGroupAddon className="text-muted-foreground">
                        { isEdit ? 'Nueva contraseña' : 'Contraseña' }
                    </InputGroupAddon>
                    <InputGroupInput
                        value={data.password}
                        onChange={e => setData('password', e.target.value)}
                    />
                </InputGroup>
            </div>

            {isEdit && (
                <div className="grid md:grid-cols-2 gap-3">
                    <SearchableSelect
                        label="Empresa"
                        placeholder="Seleccione empresa"
                        options={companies}
                        value={data.company_id}
                        onChange={val => setData('company_id', val)}
                        disabled={isEdit}   // 👈 bloqueado en edición (opcional)
                    />

                    <SearchableSelect
                        label="Rol"
                        placeholder="Seleccione rol"
                        options={roles}
                        value={data.role_id}
                        onChange={val => setData('role_id', val)}
                        disabled={isEdit}   // 👈 bloqueado en edición (opcional)
                    />

                    <SearchableSelect
                        label="Perfil"
                        placeholder="Seleccione Perfil"
                        options={profiles}
                        value={data.profile_id}
                        onChange={val => setData('profile_id', val)}
                    />

                    <SearchableSelect
                        label="Centro de Costo"
                        placeholder="Seleccione Centro de Costo"
                        options={coscens}
                        value={data.coscen_id}
                        onChange={val => setData('coscen_id', val)}
                    />

                    <SearchableSelect
                        label="Sede"
                        placeholder="Seleccione Sede"
                        options={branches}
                        value={data.branch_id}
                        onChange={val => setData('branch_id', val)}
                    />

                    <SearchableSelect
                        label="Prefijo POS"
                        placeholder="Seleccione Prefijo POS"
                        options={preposes}
                        value={data.prepos_id}
                        onChange={val => setData('prepos_id', val)}
                    />

                    <SearchableSelect
                        label="Prefijo Facturación"
                        placeholder="Seleccione Prefijo Facturación"
                        options={prefacs}
                        value={data.prefac_id}
                        onChange={val => setData('prefac_id', val)}
                    />
                </div>
            )}

        <div className="flex justify-end">
            <Button type="submit" disabled={processing}>
                {isEdit ? 'Actualizar' : 'Crear'}
            </Button>
        </div>
    </form>
  )
}


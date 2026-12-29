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

    useEffect(() => {
        loadCompanies()
        loadRoles()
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
                        disabled={isEdit}
                        onChange={e => setData('code', e.target.value)}
                    />
                </InputGroup>
                <InputGroup>
                    <InputGroupAddon className="text-muted-foreground">
                        Nombre
                    </InputGroupAddon>
                    <InputGroupInput
                        value={data.name}
                        onChange={e => setData('name', e.target.value)}
                    />
                </InputGroup>
                <InputGroup>
                    <InputGroupAddon className="text-muted-foreground">
                        Correo
                    </InputGroupAddon>
                    <InputGroupInput
                        value={data.email}
                        onChange={e => setData('email', e.target.value)}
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

            {!isEdit && (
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

                    {/* <InputGroup>
                        <InputGroupAddon className="text-muted-foreground">Perfil</InputGroupAddon>
                        <InputGroupInput
                            type="number"
                            value={data.profile_id}
                            onChange={e => setData('profile_id', e.target.value)}
                            placeholder="ID perfil"
                        />
                    </InputGroup>

                    <InputGroup>
                        <InputGroupAddon className="text-muted-foreground">Sede</InputGroupAddon>
                        <InputGroupInput
                            type="number"
                            value={data.branch_id}
                            onChange={e => setData('branch_id', e.target.value)}
                            placeholder="ID sede"
                        />
                    </InputGroup>

                    <InputGroup>
                        <InputGroupAddon className="text-muted-foreground">Centro costo</InputGroupAddon>
                        <InputGroupInput
                            type="number"
                            value={data.coscen_id}
                            onChange={e => setData('coscen_id', e.target.value)}
                            placeholder="ID centro costo"
                        />
                    </InputGroup>

                    <InputGroup>
                        <InputGroupAddon className="text-muted-foreground">Prefijo POS</InputGroupAddon>
                        <InputGroupInput
                            type="number"
                            value={data.prepos_id}
                            onChange={e => setData('prepos_id', e.target.value)}
                            placeholder="ID prefijo POS"
                        />
                    </InputGroup>

                    <InputGroup>
                        <InputGroupAddon className="text-muted-foreground">Prefijo FAC</InputGroupAddon>
                        <InputGroupInput
                            type="number"
                            value={data.prefac_id}
                            onChange={e => setData('prefac_id', e.target.value)}
                            placeholder="ID prefijo facturación"
                        />
                    </InputGroup> */}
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


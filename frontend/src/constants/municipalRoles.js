// Cargos oficiales basados en el Código Municipal de Costa Rica (Ley N.º 7794)
export const MUNICIPAL_ROLE_GROUPS = [
  {
    group: 'Gobierno Local y Dirección Superior',
    roles: [
      'Administrador Municipal',
      'Alcalde / Alcaldesa Municipal',
      'Vicealcalde / Vicealcaldesa Municipal',
      'Regidor(a) del Concejo Municipal',
      'Síndico(a) Distrital',
      'Secretaría del Concejo Municipal'
    ]
  },
  {
    group: 'Fiscalización y Atención Ciudadana',
    roles: [
      'Auditor(a) Interno(a) Municipal',
      'Contralor(a) de Servicios'
    ]
  },
  {
    group: 'Ingeniería, Obras y Servicios Urbanos',
    roles: [
      'Director(a) de Ingeniería y Obras Públicas',
      'Gestor(a) de Red Vial Cantonal (UTGV)',
      'Inspector(a) de Obras y Control Urbano',
      'Jefe(a) de Cuadrilla de Mantenimiento Vial',
      'Gestor(a) Ambiental / Residuos Sólidos',
      'Encargado(a) de Parques, Aseo y Ornato',
      'Coordinador(a) de Alumbrado y Servicios Públicos'
    ]
  },
  {
    group: 'Seguridad y Emergencias',
    roles: [
      'Oficial / Jefe(a) de Policía Municipal',
      'Coordinador(a) de Emergencias (CME)'
    ]
  },
  {
    group: 'Área Administrativa, Financiera y Social',
    roles: [
      'Director(a) Financiero / Tesorería',
      'Gestor(a) Tributario y Patentes',
      'Proveedor(a) Institucional',
      'Asesor(a) Jurídico(a) Municipal',
      'Encargado(a) de Tecnologías de Información (TI)',
      'Gestor(a) de Desarrollo Social y Comunitario'
    ]
  }
]

export const ALL_MUNICIPAL_ROLES = MUNICIPAL_ROLE_GROUPS.flatMap((g) => g.roles)

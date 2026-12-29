<?php

namespace App\Support;

class UserContext
{
    public static function branch()
    {
        return session('branch_id');
    }

    public static function coscen()
    {
        return session('coscen_id');
    }

    public static function prepos()
    {
        return session('prepos_id');
    }

    public static function prefac()
    {
        return session('prefac_id');
    }

    public static function profile()
    {
        return session('profile_id');
    }
}
